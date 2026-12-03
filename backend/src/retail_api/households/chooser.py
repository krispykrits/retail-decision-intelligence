import sqlalchemy as sa

from retail_api.households.queries import HouseholdNotFound, HouseholdReads, purchase_scope
from retail_api.households.schemas import (
    ChooserCriteria,
    ChooserFilters,
    ChooserOptions,
    ChooserSummary,
    HouseholdChoice,
    HouseholdChoices,
)
from retail_api.imports.schema_v1 import households, transactions

DEMOGRAPHICS = ("age_range", "income_range", "household_size")


def scoped_activity(
    reads: HouseholdReads, filters: ChooserCriteria
) -> tuple[sa.Subquery, list[sa.ColumnElement[bool]]]:
    profile_filters: list[sa.ColumnElement[bool]] = []
    for field in DEMOGRAPHICS:
        value = getattr(filters, field)
        if value is not None:
            profile_filters.append(sa.func.coalesce(households.c[field], "Unknown") == value)
    if filters.loyalty:
        profile_filters.append(households.c.loyalty_flag == filters.loyalty)
    if filters.id:
        try:
            household_id = reads.find(filters.id)["household_id"]
        except HouseholdNotFound:
            profile_filters.append(sa.false())
        else:
            profile_filters.append(households.c.household_id == household_id)

    # Restrict the aggregate to matching profiles before reading their transactions.
    candidates = (
        sa.select(households.c.household_id, households.c.loyalty_flag)
        .where(*profile_filters)
        .cte("household_candidates")
    )
    activity = (
        sa.select(
            transactions.c.household_id,
            sa.func.max(sa.case((transactions.c.units > 0, transactions.c.purchase_date))).label(
                "last_purchase"
            ),
            sa.func.count(sa.distinct(transactions.c.basket_id)).label("basket_count"),
            sa.func.sum(transactions.c.spend).label("net_spend"),
        )
        .select_from(
            transactions.join(candidates, transactions.c.household_id == candidates.c.household_id)
        )
        .where(*purchase_scope(filters))
        .group_by(transactions.c.household_id)
        .subquery()
    )
    matching = (
        sa.select(
            candidates.c.household_id,
            candidates.c.loyalty_flag,
            activity.c.last_purchase,
            sa.func.coalesce(activity.c.basket_count, 0).label("basket_count"),
            sa.func.coalesce(activity.c.net_spend, 0).label("net_spend"),
        )
        .select_from(
            candidates.outerjoin(activity, candidates.c.household_id == activity.c.household_id)
        )
        .subquery()
    )
    c = matching.c
    metrics: list[sa.ColumnElement[bool]] = []
    if filters.min_spend is not None:
        metrics.append(c.net_spend >= filters.min_spend)
    if filters.min_baskets is not None:
        metrics.append(c.basket_count >= filters.min_baskets)
    if filters.purchased_since:
        metrics.append(c.last_purchase >= filters.purchased_since)

    return matching, metrics


def result_scope(
    last_purchase: sa.ColumnElement[object], filters: ChooserCriteria
) -> list[sa.ColumnElement[bool]]:
    if filters.activity == "with_purchases":
        return [last_purchase.is_not(None)]
    if filters.activity == "without_purchases":
        return [last_purchase.is_(None)]
    return []


def browse(reads: HouseholdReads, filters: ChooserFilters) -> HouseholdChoices:
    matching, metrics = scoped_activity(reads, filters)
    c = matching.c
    sort_column = c[filters.sort]
    order: list[sa.ColumnElement[object]] = [
        sort_column.asc() if filters.direction == "asc" else sort_column.desc(),
        c.household_id.asc(),
    ]
    if filters.sort == "last_purchase":
        order.insert(0, sa.case((c.last_purchase.is_(None), 1), else_=0))
    statement = (
        sa.select(matching)
        .where(*metrics, *result_scope(c.last_purchase, filters))
        .order_by(*order)
        .offset((filters.page - 1) * filters.page_size)
        .limit(filters.page_size)
    )
    return HouseholdChoices(
        filters=filters,
        source=reads.source,
        rows=[
            HouseholdChoice.model_validate(row) for row in reads.db.execute(statement).mappings()
        ],
    )


def summarize(reads: HouseholdReads, filters: ChooserCriteria) -> ChooserSummary:
    matching, metrics = scoped_activity(reads, filters)
    active, total = reads.db.execute(
        sa.select(sa.func.count(matching.c.last_purchase), sa.func.count())
        .select_from(matching)
        .where(*metrics)
    ).one()
    result_count = {"with_purchases": active, "without_purchases": total - active, "all": total}
    options: dict[str, set[str]] = {field: set() for field in DEMOGRAPHICS}
    for row in reads.db.execute(
        sa.select(*(households.c[field] for field in DEMOGRAPHICS)).distinct()
    ).mappings():
        for field in DEMOGRAPHICS:
            options[field].add(row[field] or "Unknown")
    return ChooserSummary(
        source=reads.source,
        with_purchases=active,
        without_purchases=total - active,
        result_count=result_count[filters.activity],
        options=ChooserOptions(**{field: sorted(values) for field, values in options.items()}),
    )
