from datetime import UTC, date, timedelta
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.engine import Connection, RowMapping

from retail_api.forecasts.queries import (
    COMMODITY,
    PURCHASE_DATE,
    REGION,
    DemandQueries,
    check_scope,
    cutoff,
    demand_scope,
)
from retail_api.forecasts.schema_v1 import accuracy_checks
from retail_api.forecasts.schema_v2 import forecast_runs
from retail_api.forecasts.schemas import (
    AccuracyEvidence,
    CommodityDemand,
    CommodityDemandRow,
    ForecastDriverRow,
    ForecastDrivers,
    ForecastHorizon,
    ForecastOverview,
    ForecastProjection,
    ForecastRun,
    ForecastRunSummary,
    ForecastSeries,
    ForecastWeek,
    ObservedWeek,
)
from retail_api.imports.queries import transaction_product_versions
from retail_api.imports.schema_v1 import products, transactions

checks = accuracy_checks.c
runs = forecast_runs.c
run_source = accuracy_checks.join(forecast_runs)
run_summary = sa.select(
    checks.id,
    checks.checked_at,
    checks.status,
    checks.commodity,
    checks.region,
    checks.transaction_version,
    checks.product_version,
    checks.model_version,
    runs.as_of,
    runs.calendar_version,
).select_from(run_source)


def read_summary(row: RowMapping) -> ForecastRunSummary:
    return ForecastRunSummary.model_validate(
        {**row, "checked_at": row.checked_at.replace(tzinfo=UTC), "region": row.region or None}
    )


def read_run(row: RowMapping) -> ForecastRun:
    return ForecastRun(
        **read_summary(row).model_dump(),
        projection=ForecastProjection.model_validate_json(row.prediction),
        evaluation=AccuracyEvidence.model_validate_json(row.evidence),
    )


def check_versions(db: Connection, versions: tuple[int, int]) -> None:
    if transaction_product_versions(db) != versions:
        raise RuntimeError("The purchase data changed while loading. Please retry.")


def overview(db: Connection, commodity: str | None, region: str | None) -> ForecastOverview:
    versions = transaction_product_versions(db)
    commodities, regions, commodity = demand_scope(db, commodity, region)
    coverage, _ = DemandQueries(db, commodity, region).weekly_history()
    summaries = []
    if commodity:
        query = (
            run_summary.where(*check_scope(commodity, region, versions))
            .order_by(runs.as_of.desc(), checks.checked_at.desc(), checks.id.desc())
            .limit(50)
        )
        summaries = [read_summary(row) for row in db.execute(query).mappings()]
    check_versions(db, versions)
    return ForecastOverview(
        commodities=commodities,
        regions=regions,
        commodity=commodity,
        region=region,
        coverage=coverage,
        runs=summaries,
    )


def run_by_id(db: Connection, run_id: UUID) -> ForecastRun | None:
    versions = transaction_product_versions(db)
    statement = run_summary.add_columns(runs.prediction, checks.evidence).where(
        checks.id == run_id,
        checks.transaction_version == versions[0],
        checks.product_version == versions[1],
    )
    row = db.execute(statement).mappings().one_or_none()
    check_versions(db, versions)
    return read_run(row) if row is not None else None


def series(
    db: Connection,
    commodity: str,
    region: str | None,
    horizon: ForecastHorizon | None,
    as_of: date | None,
    run_id: UUID | None = None,
) -> ForecastSeries:
    versions = transaction_product_versions(db)
    demand_scope(db, commodity, region)
    effective_date = cutoff(as_of) if as_of else None
    query = run_summary.add_columns(runs.prediction, checks.evidence).where(
        *check_scope(commodity, region, versions)
    )
    if run_id is not None:
        query = query.where(checks.id == run_id)
    if effective_date is not None:
        query = query.where(runs.as_of == effective_date)
    row = (
        db.execute(
            query.order_by(runs.as_of.desc(), checks.checked_at.desc(), checks.id.desc()).limit(1)
        )
        .mappings()
        .first()
    )
    run = read_run(row) if row is not None else None
    if run is not None:
        effective_date = run.as_of

    demand = DemandQueries(db, commodity, region)
    coverage, totals = demand.weekly_history(effective_date)
    first, last = coverage.first_complete_week, coverage.last_complete_week_end
    recorded = demand.recorded_weeks(first, last) if first and last else set()
    forecast: list[ForecastWeek] = (
        [point for point in run.projection.points if horizon is None or point.horizon == horizon]
        if run is not None
        else []
    )
    if forecast:
        reason = "Forecasts start after the saved cutoff."
    elif run is not None:
        reason = run.evaluation.reason
    elif run_id is not None or as_of is not None:
        reason = "This forecast is unavailable for the selected filters or current purchase data."
    else:
        reason = "No saved forecast matches this scope and the current purchase data."
    check_versions(db, versions)
    return ForecastSeries(
        commodity=commodity,
        region=region,
        as_of=effective_date or last,
        horizon=horizon,
        run=read_summary(row) if row is not None else None,
        reason=reason,
        observed=[
            ObservedWeek(week_start=week, units=totals.get(week, 0)) for week in sorted(recorded)
        ],
        forecast=forecast,
    )


def commodity_demand(db: Connection, region: str | None) -> CommodityDemand:
    versions = transaction_product_versions(db)
    if region is not None and not db.scalar(sa.select(REGION).where(REGION == region).limit(1)):
        raise ValueError("Choose a recorded region.")
    coverage, _ = DemandQueries(db, None, region).weekly_history()
    first, last = coverage.first_complete_week, coverage.last_complete_week_end
    if first is None or last is None:
        return CommodityDemand(from_date=None, to_date=None, items=[])
    start = max(first, last - timedelta(days=55))
    total = sa.func.sum(sa.cast(transactions.c.units, sa.BigInteger))
    query = (
        sa.select(COMMODITY, total)
        .select_from(transactions.join(products))
        .where(PURCHASE_DATE.between(start, last))
        .group_by(COMMODITY)
        .order_by(total.desc(), COMMODITY)
    )
    if region is not None:
        query = query.where(REGION == region)
    items = [CommodityDemandRow(commodity=name, units=units) for name, units in db.execute(query)]
    check_versions(db, versions)
    return CommodityDemand(from_date=start, to_date=last, items=items)


def drivers(run: ForecastRun) -> ForecastDrivers:
    return ForecastDrivers(
        run=ForecastRunSummary.model_validate(run.model_dump()),
        weeks=[
            ForecastDriverRow(
                week_start=point.week_start,
                horizon=point.horizon,
                model=point.model,
                inputs=point.inputs,
            )
            for point in run.projection.points
        ],
    )
