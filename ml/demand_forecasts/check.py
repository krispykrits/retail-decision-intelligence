"""Run and save forecast accuracy checks."""

import argparse
import logging
from collections import Counter
from datetime import UTC, date, datetime
from uuid import uuid4

import sqlalchemy as sa
from sqlalchemy.engine import Engine

from ml.demand_forecasts.backtest import MODEL_VERSION, HolidayCalendar, forecast_run
from retail_api.config import Settings
from retail_api.database import create_database_engine
from retail_api.external.calendar import read_holidays, read_source
from retail_api.forecasts.queries import COMMODITY, REGION, DemandQueries, cutoff
from retail_api.forecasts.schema_v1 import accuracy_checks
from retail_api.forecasts.schema_v2 import forecast_runs
from retail_api.forecasts.schemas import AccuracyEvidence, CheckStatus, ForecastProjection
from retail_api.imports.queries import transaction_product_versions

logger = logging.getLogger(__name__)


def run_check(
    engine: Engine,
    commodity: str,
    region: str | None,
    versions: tuple[int, int],
    as_of: date | None = None,
) -> CheckStatus:
    with engine.connect() as db:
        queries = DemandQueries(db, commodity, region)
        requested = cutoff(as_of) if as_of is not None else None
        coverage, units = queries.weekly_history(requested)
        if requested is not None and coverage.last_complete_week_end != requested:
            raise RuntimeError("Choose a cutoff in the recorded complete weekly history.")
        source = read_source(db)
        calendar = HolidayCalendar.from_holidays(source.covered_years, read_holidays(db, source))
        start, end = coverage.first_complete_week, coverage.last_complete_week_end
        recorded = queries.recorded_weeks(start, end) if start and end else set()
        if transaction_product_versions(db) != versions:
            raise RuntimeError("Purchase data changed while loading. Run the check again.")

    try:
        evidence, projection = forecast_run(coverage, recorded, units, calendar)
    except (ArithmeticError, ValueError):
        logger.exception("Demand backtest failed for %s / %s", commodity, region or "all regions")
        evidence = AccuracyEvidence(
            status="failed", reason="The accuracy check could not finish. Run it again."
        )
        projection = ForecastProjection(coverage=coverage)

    check_id = uuid4()
    with engine.begin() as db:
        if transaction_product_versions(db) != versions:
            raise RuntimeError("Purchase data changed during the check. Run the check again.")
        db.execute(
            accuracy_checks.insert().values(
                id=check_id,
                commodity=commodity,
                region=region or "",
                transaction_version=versions[0],
                product_version=versions[1],
                model_version=MODEL_VERSION,
                checked_at=datetime.now(UTC).replace(tzinfo=None),
                status=evidence.status,
                evidence=evidence.model_dump_json(),
            )
        )
        if read_source(db).version != source.version:
            raise RuntimeError("The holiday calendar changed during the check. Run it again.")
        db.execute(
            forecast_runs.insert().values(
                id=check_id,
                as_of=end,
                calendar_version=source.version,
                prediction=projection.model_dump_json(),
            )
        )
    print(
        f"{commodity} / {region or 'all regions'}: {check_id} {evidence.status} — {evidence.reason}"
    )
    return evidence.status


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    scope = parser.add_mutually_exclusive_group(required=True)
    scope.add_argument("--commodity")
    scope.add_argument("--all-commodities", action="store_true", help="Check every commodity.")
    parser.add_argument("--region", help="Omit to use all regions together.")
    parser.add_argument(
        "--as-of", type=date.fromisoformat, help="Use the completed Sunday on or before YYYY-MM-DD."
    )
    args = parser.parse_args()
    engine = create_database_engine(Settings(), query_timeout=60)
    try:
        with engine.connect() as db:
            versions = transaction_product_versions(db)
            commodities = list(db.scalars(sa.select(COMMODITY).distinct().order_by(COMMODITY)))
            if args.commodity and args.commodity not in commodities:
                parser.error("Choose a recorded commodity.")
            if args.region and not db.scalar(
                sa.select(REGION).where(REGION == args.region).limit(1)
            ):
                parser.error("Choose a recorded region.")
            if not commodities:
                parser.error("Import product data before running a check.")
            columns = accuracy_checks.c
            prior = set()
            if args.all_commodities and args.as_of is None:
                calendar_version = read_source(db).version
                forecast = forecast_runs.c
                coverage, _ = DemandQueries(db, None, args.region).weekly_history()
                prior = set(
                    db.scalars(
                        sa.select(columns.commodity)
                        .select_from(accuracy_checks.join(forecast_runs))
                        .distinct()
                        .where(
                            columns.region == (args.region or ""),
                            columns.transaction_version == versions[0],
                            columns.product_version == versions[1],
                            columns.model_version == MODEL_VERSION,
                            forecast.calendar_version == calendar_version,
                            forecast.as_of == coverage.last_complete_week_end,
                            columns.status.in_(("completed", "insufficient_history")),
                        )
                    )
                )
        counts = Counter(
            run_check(engine, commodity, args.region, versions, args.as_of)
            for commodity in ([args.commodity] if args.commodity else commodities)
            if commodity not in prior
        )
        if args.all_commodities:
            print(
                f"{counts['completed']} completed, {counts['insufficient_history']} insufficient "
                f"history, {counts['failed']} failed, {len(prior)} already checked."
            )
        return int(counts["failed"] > 0)
    except (RuntimeError, ValueError) as error:
        parser.exit(1, f"{error}\n")
    finally:
        engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
