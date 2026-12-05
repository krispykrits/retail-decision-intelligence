"""Measured household activity, using the same signed lines and scope as history."""

from calendar import monthrange
from datetime import date
from decimal import Decimal

import sqlalchemy as sa

from retail_api.households.queries import PURCHASE_DATE, HouseholdReads, purchase_scope
from retail_api.households.schemas import (
    HistoryCounts,
    HouseholdEvidence,
    HouseholdSummary,
    HouseholdTrendBucket,
    HouseholdTrends,
    ObservationWindow,
    PurchaseScope,
)
from retail_api.imports.schema_v1 import transactions


def evidence(reads: HouseholdReads, scope: PurchaseScope) -> HouseholdEvidence:
    first, last = reads.db.execute(
        sa.select(sa.func.min(PURCHASE_DATE), sa.func.max(PURCHASE_DATE))
    ).one()
    windows = []
    if first is not None and last is not None:
        start, end = max(first, scope.start or first), min(last, scope.end or last)
        if scope.year is not None:
            for month in range(8, 13):
                month_end = date(scope.year, month, monthrange(scope.year, month)[1])
                left = max(start, month_end.replace(day=month_end.day - 6))
                right = min(end, month_end)
                if left <= right:
                    windows.append(ObservationWindow(start=left, end=right))
        elif start <= end:
            windows.append(ObservationWindow(start=start, end=end))
    return HouseholdEvidence(
        filters=scope,
        windows=windows,
        observation_days=sum((window.end - window.start).days + 1 for window in windows),
        as_of=windows[-1].end if windows else None,
        source_first_date=first,
        source_last_date=last,
        source_versions=reads.versions,
    )


def summary(reads: HouseholdReads, entry: str, scope: PurchaseScope) -> HouseholdSummary:
    measured = reads.summary(entry, scope)
    source = evidence(reads, scope)
    last = measured.counts.last_purchase_date
    return HouseholdSummary(
        household_id=measured.household_id,
        counts=measured.counts,
        recency_days=(source.as_of - last).days if source.as_of and last else None,
        baskets_per_week=(
            Decimal(measured.counts.basket_count * 7) / source.observation_days
            if source.observation_days
            else None
        ),
        evidence=source,
    )


def trends(reads: HouseholdReads, entry: str, scope: PurchaseScope) -> HouseholdTrends:
    household_id = reads.find(entry)["household_id"]
    source = evidence(reads, scope)
    year = sa.extract("year", PURCHASE_DATE)
    month = sa.extract("month", PURCHASE_DATE)
    # Aggregate in SQL so trend work does not grow with the household's line count.
    rows = reads.db.execute(
        sa.select(
            year,
            month,
            sa.func.count(),
            sa.func.count(sa.distinct(transactions.c.basket_id)),
            sa.func.sum(transactions.c.spend),
            sa.func.sum(sa.cast(transactions.c.units, sa.BigInteger)),
            sa.func.min(PURCHASE_DATE),
            sa.func.max(PURCHASE_DATE),
        )
        .where(transactions.c.household_id == household_id, *purchase_scope(scope))
        .group_by(year, month)
    ).all()
    counts = {
        (int(row[0]), int(row[1])): HistoryCounts(
            result_count=row[2],
            basket_count=row[3],
            net_spend=row[4],
            net_units=row[5],
            first_purchase_date=row[6],
            last_purchase_date=row[7],
        )
        for row in rows
    }
    buckets = []
    for window in source.windows:
        cursor = window.start
        while cursor <= window.end:
            end = min(window.end, cursor.replace(day=monthrange(cursor.year, cursor.month)[1]))
            buckets.append(
                HouseholdTrendBucket(
                    start=cursor,
                    end=end,
                    observation_days=(end - cursor).days + 1,
                    counts=counts.get(
                        (cursor.year, cursor.month),
                        HistoryCounts(
                            result_count=0,
                            basket_count=0,
                            net_spend=Decimal("0.0000"),
                            net_units=0,
                            first_purchase_date=None,
                            last_purchase_date=None,
                        ),
                    ),
                )
            )
            if end == window.end:
                break
            cursor = date(end.year + (end.month == 12), end.month % 12 + 1, 1)
    return HouseholdTrends(household_id=household_id, buckets=buckets, evidence=source)
