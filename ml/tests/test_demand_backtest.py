from datetime import date, timedelta

import pytest

from ml.demand_forecasts.backtest import HolidayCalendar, error_metrics, features, forecast_run
from retail_api.external.schemas import Holiday
from retail_api.forecasts.queries import WEEK
from retail_api.forecasts.schemas import PurchaseCoverage


def coverage(weeks: list[date]) -> PurchaseCoverage:
    end = weeks[-1] + timedelta(days=6)
    return PurchaseCoverage(
        first_purchase=weeks[0],
        last_purchase=end,
        first_complete_week=weeks[0],
        last_complete_week_end=end,
        complete_weeks=len(weeks),
        weeks_with_purchases=len(weeks),
    )


def test_each_forecast_uses_only_data_available_at_its_cutoff() -> None:
    start = date(2018, 1, 1)
    weeks = [start + index * WEEK for index in range(80)]
    units = {week: 50 + index % 13 + index for index, week in enumerate(weeks)}
    history = coverage(weeks)
    calendar = HolidayCalendar.from_holidays([], [])
    result, _ = forecast_run(history, set(weeks), units, calendar)
    assert result.status == "completed"
    for horizon, row in enumerate(result.horizons, start=1):
        assert row.horizon == horizon
        assert row.weeks_tested == 26
        assert row.training_samples_max > row.training_samples_min
        assert [point.week_start for point in row.points] == weeks[-26:]
        for point in row.points:
            assert point.forecast_cutoff == point.week_start - horizon * WEEK + timedelta(days=6)
            assert point.baseline == units[point.week_start - 52 * WEEK]
        actual = [point.actual for point in row.points]
        assert row.average_miss == pytest.approx(
            sum(abs(point.actual - point.forecast) for point in row.points) / len(row.points)
        )
        assert row.overall_error_percent == pytest.approx(
            100 * row.average_miss * len(actual) / sum(map(abs, actual))
        )
        first = row.points[0]
        changed = {
            week: value if week <= first.forecast_cutoff else value * 10
            for week, value in units.items()
        }
        rerun, _ = forecast_run(history, set(weeks), changed, calendar)
        assert rerun.horizons[horizon - 1].points[0].forecast == pytest.approx(first.forecast)

    insufficient, projection = forecast_run(history, set(weeks[1:]), units, calendar)
    assert insufficient.status == "insufficient_history"
    assert insufficient.horizons == []
    assert projection.points == []


def test_error_percent_handles_zero_and_signed_units() -> None:
    assert error_metrics([0, 0], [2, 0]) == (1, None, 100)
    mae, wape, _ = error_metrics([-10, 10], [0, 5])
    assert (mae, wape) == (7.5, 75)


def test_model_selection_and_future_holiday_use() -> None:
    start = date(2019, 1, 7)
    weeks = [start + index * WEEK for index in range(98)]
    history = coverage(weeks)
    holiday = Holiday(date=date(2020, 11, 26), name="Thanksgiving Day")
    calendar = HolidayCalendar.from_holidays([2019, 2020], [holiday])
    evidence, constant = forecast_run(history, set(weeks), dict.fromkeys(weeks, 12), calendar)
    assert {point.model for point in constant.points} == {"seasonal_naive"}
    assert all(point.lower == point.forecast == point.upper == 12 for point in constant.points)
    assert evidence.horizons[0].baseline_average_miss == 0

    units = {week: 10 + index for index, week in enumerate(weeks)}
    evidence, trend = forecast_run(history, set(weeks), units, calendar)
    assert [point.horizon for point in trend.points] == [1, 2, 3, 4]
    assert all(point.week_start > weeks[-1] for point in trend.points)
    first = trend.points[0]
    assert first.model == "ridge"
    assert first.average_miss < first.baseline_average_miss
    assert first.inputs.holidays == [holiday]
    assert features([1] * 4, 3, first.week_start, calendar)[-2:] == (1, 1)
    assert features([1] * 4, 3, date(2021, 1, 4), calendar)[-2:] == (0, 0)
    assert all(
        point.residual == point.actual - point.forecast
        for row in evidence.horizons
        for point in row.points
    )
