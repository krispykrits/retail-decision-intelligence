from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from math import ceil, cos, isfinite, sin, tau
from statistics import mean

from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from threadpoolctl import threadpool_limits

from retail_api.external.schemas import Holiday
from retail_api.forecasts.queries import WEEK, monday
from retail_api.forecasts.schemas import (
    AccuracyEvidence,
    AccuracyPoint,
    ForecastHorizon,
    ForecastInputs,
    ForecastPoint,
    ForecastProjection,
    HorizonAccuracy,
    PurchaseCoverage,
)

MODEL_VERSION = "ridge-lag-holiday-v2"
HORIZONS = tuple(ForecastHorizon)
LAG_WEEKS = 4
SEASONAL_LAG = 52
MIN_TEST_WEEKS = 12
MAX_TEST_WEEKS = 26
INTERVAL_COVERAGE = 0.8
FeatureRow = tuple[float, float, float, float, int, int]


@dataclass(frozen=True)
class HolidayCalendar:
    covered_years: frozenset[int]
    dates: dict[date, list[Holiday]]

    @classmethod
    def from_holidays(cls, years: list[int], holidays: list[Holiday]) -> "HolidayCalendar":
        dates: dict[date, list[Holiday]] = {}
        for holiday in holidays:
            dates.setdefault(monday(holiday.date), []).append(holiday)
        return cls(frozenset(years), dates)

    def week(self, start: date) -> tuple[bool, list[Holiday]]:
        covered = start.year in self.covered_years and (start + timedelta(days=6)).year in (
            self.covered_years
        )
        return covered, self.dates.get(start, []) if covered else []


def features(
    units: Sequence[int], origin: int, target_week: date, calendar: HolidayCalendar
) -> FeatureRow:
    season = tau * (target_week.isocalendar().week - 1) / SEASONAL_LAG
    covered, holidays = calendar.week(target_week)
    return (
        units[origin],
        mean(units[origin - LAG_WEEKS + 1 : origin + 1]),
        sin(season),
        cos(season),
        len(holidays),
        int(covered),
    )


def error_metrics(
    actual: Sequence[int], forecast: Sequence[float]
) -> tuple[float, float | None, float]:
    pairs = list(zip(actual, forecast, strict=True))
    errors = [abs(observed - predicted) for observed, predicted in pairs]
    total = sum(map(abs, actual))
    wape = 100 * sum(errors) / total if total else None
    smape = mean(
        200 * error / (abs(observed) + abs(predicted)) if observed or predicted else 0
        for (observed, predicted), error in zip(pairs, errors, strict=True)
    )
    return mean(errors), wape, smape


def ridge_prediction(
    rows: Sequence[FeatureRow], outcomes: Sequence[int], forecast_row: FeatureRow
) -> float:
    model = make_pipeline(StandardScaler(), Ridge(alpha=1.0))
    model.fit(rows, outcomes)
    forecast = float(model.predict([forecast_row])[0])
    if not isfinite(forecast):
        raise ArithmeticError("Non-finite weekly prediction")
    return forecast


def evaluate_horizon(
    dates: list[date],
    units: list[int],
    horizon: ForecastHorizon,
    first_target: int,
    calendar: HolidayCalendar,
) -> tuple[HorizonAccuracy, ForecastPoint]:
    first_training_target = LAG_WEEKS - 1 + horizon
    rows = [
        features(units, target - horizon, dates[target], calendar)
        for target in range(first_training_target, len(units))
    ]
    points: list[AccuracyPoint] = []
    for target in range(first_target, len(units)):
        origin = target - horizon
        training_rows = rows[: origin + 1 - first_training_target]
        prediction = ridge_prediction(
            training_rows,
            units[first_training_target : origin + 1],
            rows[target - first_training_target],
        )
        points.append(
            AccuracyPoint(
                week_start=dates[target],
                forecast_cutoff=dates[origin] + timedelta(days=6),
                actual=units[target],
                forecast=prediction,
                baseline=units[target - SEASONAL_LAG],
                residual=units[target] - prediction,
            )
        )
    actual = [point.actual for point in points]
    mae, wape, smape = error_metrics(actual, [point.forecast for point in points])
    naive_mae, naive_wape, naive_smape = error_metrics(actual, [point.baseline for point in points])
    evidence = HorizonAccuracy(
        horizon=horizon,
        average_miss=mae,
        baseline_average_miss=naive_mae,
        overall_error_percent=wape,
        baseline_overall_error_percent=naive_wape,
        symmetric_error_percent=smape,
        baseline_symmetric_error_percent=naive_smape,
        weeks_tested=len(points),
        first_training_week=dates[0],
        last_training_week_end=points[-1].forecast_cutoff,
        training_samples_min=first_target - horizon - first_training_target + 1,
        training_samples_max=len(units) - horizon - first_training_target,
        points=points,
    )
    future = dates[-1] + horizon * WEEK
    baseline_index = len(units) - 1 + horizon - SEASONAL_LAG
    baseline = units[baseline_index]
    candidate_wins = mae < naive_mae
    forecast_row = features(units, len(units) - 1, future, calendar)
    forecast = (
        ridge_prediction(rows, units[first_training_target:], forecast_row)
        if candidate_wins
        else float(baseline)
    )
    errors = sorted(
        abs(point.actual - (point.forecast if candidate_wins else point.baseline))
        for point in points
    )
    margin = errors[ceil(INTERVAL_COVERAGE * len(errors)) - 1]
    covered, holidays = calendar.week(future)
    projection = ForecastPoint(
        horizon=horizon,
        week_start=future,
        forecast=forecast,
        model="ridge" if candidate_wins else "seasonal_naive",
        average_miss=mae if candidate_wins else naive_mae,
        baseline_average_miss=naive_mae,
        lower=forecast - margin,
        upper=forecast + margin,
        inputs=ForecastInputs(
            last_week_units=units[-1],
            trailing_four_week_average=forecast_row[1],
            seasonal_reference_week=dates[baseline_index],
            seasonal_reference_units=baseline,
            holiday_calendar_covered=covered,
            holidays=holidays,
        ),
    )
    return evidence, projection


def forecast_run(
    coverage: PurchaseCoverage,
    recorded: set[date],
    units_by_week: dict[date, int],
    calendar: HolidayCalendar,
) -> tuple[AccuracyEvidence, ForecastProjection]:
    projection = ForecastProjection(coverage=coverage)
    start, weeks = coverage.first_complete_week, coverage.complete_weeks
    if start is None or weeks < SEASONAL_LAG + MIN_TEST_WEEKS:
        reason = f"At least {SEASONAL_LAG + MIN_TEST_WEEKS} complete weeks are needed."
    elif coverage.weeks_with_purchases < SEASONAL_LAG:
        reason = f"At least {SEASONAL_LAG} weeks with purchases for this commodity are needed."
    else:
        dates = [start + index * WEEK for index in range(weeks)]
        if all(week in recorded for week in dates):
            # No commodity lines within a recorded week means zero recorded net units.
            units = [units_by_week.get(week, 0) for week in dates]
            first_target = max(SEASONAL_LAG, weeks - MAX_TEST_WEEKS)
            with threadpool_limits(limits=1):
                evaluated = [
                    evaluate_horizon(dates, units, horizon, first_target, calendar)
                    for horizon in HORIZONS
                ]
            projection.points = [point for _, point in evaluated]
            return AccuracyEvidence(
                status="completed",
                reason="Both forecasts were compared against the same recorded weeks.",
                horizons=[evidence for evidence, _ in evaluated],
            ), projection
        reason = "Some weeks have no recorded activity for this region."
    return AccuracyEvidence(status="insufficient_history", reason=reason), projection
