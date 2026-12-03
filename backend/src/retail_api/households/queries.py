from calendar import monthrange
from datetime import date
from decimal import Decimal
from typing import Any

import sqlalchemy as sa

from retail_api.households.schemas import (
    DataVersions,
    HistoryCounts,
    HistoryFilters,
    HouseholdProfile,
    PurchaseHistory,
    PurchaseLine,
    PurchaseRows,
    PurchaseScope,
    PurchaseSummary,
)
from retail_api.imports.queries import revision
from retail_api.imports.schema_v1 import household_fields, households, products, transactions
from retail_api.imports.schemas import Dataset

HOUSEHOLD_ID = households.c.household_id
PURCHASE_DATE = transactions.c.purchase_date
HISTORY_SOURCE = transactions.join(households).join(products)
SORT_COLUMNS = (
    transactions.c.household_id,
    transactions.c.basket_id,
    PURCHASE_DATE,
    transactions.c.product_id,
    products.c.department,
    products.c.commodity,
    transactions.c.line_id,
)


class HouseholdNotFound(Exception):
    pass


class AmbiguousHousehold(Exception):
    pass


def read_versions(db: sa.Connection) -> DataVersions:
    household, transaction, product = db.execute(
        sa.select(
            revision(Dataset.HOUSEHOLDS),
            revision(Dataset.TRANSACTIONS),
            revision(Dataset.PRODUCTS),
        )
    ).one()
    return DataVersions(households=household, transactions=transaction, products=product)


def purchase_scope(filters: PurchaseScope) -> list[sa.ColumnElement[bool]]:
    conditions: list[sa.ColumnElement[bool]] = []
    if filters.start:
        conditions.append(PURCHASE_DATE >= filters.start)
    if filters.end:
        conditions.append(PURCHASE_DATE <= filters.end)
    if filters.region:
        conditions.append(transactions.c.store_region == filters.region)
    if (year := filters.year) is not None:
        windows = []
        for month in range(8, 13):
            last_day = monthrange(year, month)[1]
            windows.append(
                PURCHASE_DATE.between(date(year, month, last_day - 6), date(year, month, last_day))
            )
        conditions.append(sa.or_(*windows))
    return conditions


def demographics(profile: sa.RowMapping) -> dict[str, Any]:
    values = {field: profile[field] or "Unknown" for field in household_fields}
    if values["loyalty_flag"] not in ("Y", "N"):
        values["loyalty_flag"] = "Unknown"
    return values


class HouseholdReads:
    def __init__(self, db: sa.Connection) -> None:
        self.db = db
        self.source = read_versions(db)

    def find(self, entry: str) -> sa.RowMapping:
        fields = sa.select(HOUSEHOLD_ID, *(households.c[field] for field in household_fields))
        exact = self.db.execute(fields.where(HOUSEHOLD_ID == entry)).mappings().one_or_none()
        if exact is not None:
            return exact
        if len(entry) < 32 and (len(entry) == 1 or not entry.startswith("0")):
            # Imported keys retain their original width. Each candidate is an indexed equality.
            padded = [entry.zfill(width) for width in range(len(entry) + 1, 33)]
            matches = (
                self.db.execute(fields.where(HOUSEHOLD_ID.in_(padded)).limit(2)).mappings().all()
            )
            if len(matches) > 1:
                raise AmbiguousHousehold
            if matches:
                return matches[0]
        raise HouseholdNotFound

    def counts(self, conditions: list[sa.ColumnElement[bool]]) -> HistoryCounts:
        # The transaction foreign keys guarantee that every counted row joins to both dimensions.
        count, baskets, spend, units, first, last = self.db.execute(
            sa.select(
                sa.func.count(),
                sa.func.count(sa.distinct(transactions.c.basket_id)),
                sa.func.sum(transactions.c.spend),
                sa.func.sum(sa.cast(transactions.c.units, sa.BigInteger)),
                sa.func.min(PURCHASE_DATE),
                sa.func.max(PURCHASE_DATE),
            ).where(*conditions)
        ).one()
        return HistoryCounts(
            result_count=count,
            basket_count=baskets,
            net_spend=spend if spend is not None else Decimal("0.0000"),
            net_units=units or 0,
            first_purchase_date=first,
            last_purchase_date=last,
        )

    def profile(self, entry: str) -> HouseholdProfile:
        household = self.find(entry)
        household_id = household["household_id"]
        return HouseholdProfile(
            household_id=household_id,
            **demographics(household),
            counts=self.counts([transactions.c.household_id == household_id]),
            source=self.source,
        )

    def summary(self, entry: str, filters: PurchaseScope) -> PurchaseSummary:
        household_id = self.find(entry)["household_id"]
        conditions = [transactions.c.household_id == household_id, *purchase_scope(filters)]
        return PurchaseSummary(
            household_id=household_id, counts=self.counts(conditions), source=self.source
        )

    def _page(self, household_id: str, filters: HistoryFilters) -> PurchaseRows:
        conditions = [transactions.c.household_id == household_id, *purchase_scope(filters)]
        statement = (
            sa.select(
                *SORT_COLUMNS,
                products.c.brand_type,
                products.c.natural_organic_flag,
                transactions.c.store_region,
                transactions.c.spend,
                transactions.c.units,
                transactions.c.week_number,
                transactions.c.year,
            )
            .select_from(HISTORY_SOURCE)
            .where(*conditions)
            .order_by(*SORT_COLUMNS)
            .offset((filters.page - 1) * filters.page_size)
            .limit(filters.page_size)
        )
        return PurchaseRows(
            household_id=household_id,
            filters=filters,
            source=self.source,
            rows=[
                PurchaseLine.model_validate(row) for row in self.db.execute(statement).mappings()
            ],
        )

    def page(self, entry: str, filters: HistoryFilters) -> PurchaseRows:
        return self._page(self.find(entry)["household_id"], filters)

    def history(self, entry: str, filters: HistoryFilters) -> PurchaseHistory:
        summary = self.summary(entry, filters)
        page = self._page(summary.household_id, filters)
        return PurchaseHistory(
            household_id=page.household_id,
            filters=page.filters,
            source=page.source,
            rows=page.rows,
            counts=summary.counts,
        )

    def source_changed(self) -> bool:
        return read_versions(self.db) != self.source
