"""Descriptive comparisons of recorded purchases around federal holiday dates."""

from datetime import date
from decimal import Decimal

import sqlalchemy as sa
from sqlalchemy.engine import Connection

from retail_api.external.calendar import read_holidays, read_source, uncovered_years
from retail_api.external.schemas import (
    MAX_IMPACT_DAYS,
    Comparison,
    DailyDemand,
    ExternalImpact,
    Holiday,
    HolidayComparison,
    ImpactFilters,
    MatchedDay,
)
from retail_api.imports.schema_v1 import products, transactions

PURCHASE_DATE = transactions.c.purchase_date
CONTROL_WEEKS = (2, 3, 4)
CAVEATS = [
    "These are observed differences. Promotions, seasonality and other factors may also matter.",
    "Dates are nationwide federal observances. Retail opening hours may differ.",
    "Comparisons use nearby recorded days on the same weekday and in the same calendar year.",
]


def bounds(db: Connection, filters: ImpactFilters) -> tuple[date | None, date | None]:
    query = sa.select(PURCHASE_DATE)
    if filters.region:
        query = query.where(transactions.c.store_region == filters.region)
    first, last = db.execute(
        sa.select(
            query.order_by(PURCHASE_DATE).limit(1).scalar_subquery(),
            query.order_by(PURCHASE_DATE.desc()).limit(1).scalar_subquery(),
        )
    ).one()
    start, end = filters.from_date, filters.to_date
    if start and end:
        return start, end
    if start and last:
        cap = date.fromordinal(min(date.max.toordinal(), start.toordinal() + MAX_IMPACT_DAYS - 1))
        return start, max(start, min(last, cap))
    end = end or last
    if end and first:
        earliest = date.fromordinal(max(1, end.toordinal() - MAX_IMPACT_DAYS + 1))
        return min(end, max(first, earliest)), end
    return start, end


def category_conditions(filters: ImpactFilters) -> list[sa.ColumnElement[bool]]:
    return [
        products.c[field] == value
        for field, value in (
            ("commodity", filters.commodity),
            ("department", filters.department),
        )
        if value is not None
    ]


def daily_values(
    db: Connection, first: date, last: date, filters: ImpactFilters
) -> dict[date, Decimal]:
    value: sa.ColumnElement[object] = (
        transactions.c.spend
        if filters.metric == "spend"
        else sa.cast(transactions.c.units, sa.BigInteger)
    )
    category = category_conditions(filters)
    # A day with regional records but no matching product lines has a measured zero.
    source = transactions.join(products) if category else transactions
    if category:
        value = sa.case((sa.and_(*category), value), else_=0)
    statement = (
        sa.select(PURCHASE_DATE, sa.func.sum(value))
        .select_from(source)
        .where(PURCHASE_DATE.between(first, last))
        .group_by(PURCHASE_DATE)
        .order_by(PURCHASE_DATE)
    )
    if filters.region:
        statement = statement.where(transactions.c.store_region == filters.region)
    return {day: Decimal(amount) for day, amount in db.execute(statement)}


def summarize(days: list[MatchedDay]) -> Comparison | None:
    if not days:
        return None
    observed = sum((item.observed for item in days), Decimal(0)) / len(days)
    baseline = sum((item.baseline for item in days), Decimal(0)) / len(days)
    difference = observed - baseline
    return Comparison(
        observed_daily_average=observed,
        baseline_daily_average=baseline,
        difference=difference,
        percent_difference=difference / baseline * 100 if baseline > 0 else None,
    )


def match_days(
    holiday: Holiday,
    window: int,
    recorded: dict[date, Decimal],
    excluded: set[int],
    covered: set[int],
) -> list[MatchedDay]:
    matches = []
    for offset in range(-window, window + 1):
        ordinal = holiday.date.toordinal() + offset
        day = date.fromordinal(ordinal)
        if day not in recorded or day.year not in covered:
            return []
        controls = []
        for direction in (-1, 1):
            for weeks in CONTROL_WEEKS:
                candidate_ordinal = ordinal + direction * 7 * weeks
                if not (1 <= candidate_ordinal <= date.max.toordinal()):
                    continue
                candidate = date.fromordinal(candidate_ordinal)
                if (
                    candidate.year == day.year
                    and candidate in recorded
                    and candidate_ordinal not in excluded
                ):
                    controls.append(candidate)
                    break
        if not controls:
            return []
        matches.append(
            MatchedDay(
                date=day,
                observed=recorded[day],
                comparison_dates=controls,
                baseline=sum((recorded[control] for control in controls), Decimal(0))
                / len(controls),
            )
        )
    return matches


def impact(db: Connection, filters: ImpactFilters) -> ExternalImpact:
    first, last = bounds(db, filters)
    source = read_source(db)
    missing = uncovered_years(first, last, source)
    events: list[HolidayComparison] = []
    recorded: dict[date, Decimal] = {}
    holiday_by_day: dict[date, str] = {}
    if first and last:
        recorded = daily_values(db, first, last, filters)
        holidays = read_holidays(db, source)
        holiday_by_day = {item.date: item.name for item in holidays}
        excluded = {
            item.date.toordinal() + offset
            for item in holidays
            for offset in range(-filters.window, filters.window + 1)
        }
        covered = set(source.covered_years)
        for holiday in holidays:
            if first <= holiday.date <= last:
                days = match_days(holiday, filters.window, recorded, excluded, covered)
                events.append(
                    HolidayComparison(
                        holiday=holiday, matched_days=days, comparison=summarize(days)
                    )
                )
    result = summarize([day for event in events for day in event.matched_days])
    return ExternalImpact(
        status="available" if result else "insufficient_data" if source.version else "unavailable",
        source=source,
        from_date=first,
        to_date=last,
        uncovered_years=missing,
        comparisons=events,
        comparison=result,
        matched_holidays=sum(event.comparison is not None for event in events),
        daily=[
            DailyDemand(date=day, value=value, holiday=holiday_by_day.get(day))
            for day, value in recorded.items()
        ],
        caveats=CAVEATS,
    )
