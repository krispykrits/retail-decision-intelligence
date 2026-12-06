from datetime import date
from typing import Annotated

import sqlalchemy as sa
from fastapi import APIRouter, HTTPException, Query, Request, Response

from retail_api.accounts.schemas import ErrorResponse
from retail_api.external.calendar import (
    VERIFIED_YEARS,
    read_holidays,
    read_source,
    refresh,
    uncovered_years,
)
from retail_api.external.impact import category_conditions, impact
from retail_api.external.schemas import (
    MAX_IMPACT_DAYS,
    CalendarSource,
    DateFilters,
    ExternalImpact,
    HolidayList,
    ImpactFilters,
)
from retail_api.imports.schema_v1 import products

router = APIRouter(
    tags=["External Factors"],
    responses={
        401: {"model": ErrorResponse, "description": "Sign in required"},
        503: {"model": ErrorResponse, "description": "External factors temporarily unavailable"},
    },
)


@router.get("/external/sources", summary="Read the holiday source and its coverage")
def sources(request: Request, response: Response) -> list[CalendarSource]:
    response.headers["Cache-Control"] = "no-store"
    with request.app.state.database.connect() as db:
        return [read_source(db)]


@router.get("/external/holidays", summary="List observed federal holidays in a date range")
def holidays(
    request: Request, response: Response, filters: Annotated[DateFilters, Query()]
) -> HolidayList:
    response.headers["Cache-Control"] = "no-store"
    with request.app.state.database.connect() as db:
        source = read_source(db)
        start = filters.from_date or date(min(VERIFIED_YEARS), 1, 1)
        end = filters.to_date or date(max(VERIFIED_YEARS), 12, 31)
        if start > end:
            start = end = filters.from_date or filters.to_date or start
        return HolidayList(
            holidays=read_holidays(db, source, filters.from_date, filters.to_date),
            uncovered_years=uncovered_years(start, end, source),
        )


@router.get("/external/commodities", summary="List imported commodity names")
def commodities(request: Request, response: Response) -> list[str]:
    response.headers["Cache-Control"] = "no-store"
    commodity = products.c.commodity
    statement = sa.select(commodity).where(commodity.is_not(None), commodity != "").distinct()
    with request.app.state.database.connect() as db:
        return list(db.scalars(statement.order_by(commodity)))


@router.get("/external/impact", summary="Compare holiday demand with matched weekdays")
def comparison(
    request: Request, response: Response, filters: Annotated[ImpactFilters, Query()]
) -> ExternalImpact:
    if (
        filters.from_date
        and filters.to_date
        and (filters.to_date - filters.from_date).days >= MAX_IMPACT_DAYS
    ):
        raise HTTPException(422, f"Choose up to {MAX_IMPACT_DAYS} calendar days.")
    response.headers["Cache-Control"] = "no-store"
    with request.app.state.database.connect() as db:
        category = category_conditions(filters)
        if category:
            found = db.scalar(sa.select(products.c.product_id).where(*category).limit(1))
            if found is None:
                raise HTTPException(422, "Choose a recorded commodity or department.")
        return impact(db, filters)


@router.post(
    "/admin/external/refresh",
    summary="Fetch and verify the pinned federal holiday archive",
    description=(
        "Administrator and CSRF token required. A failed refresh retains the last good data."
    ),
    responses={
        403: {"model": ErrorResponse, "description": "Administrator and CSRF token required"}
    },
)
def refresh_calendar(request: Request, response: Response) -> CalendarSource:
    response.headers["Cache-Control"] = "no-store"
    return refresh(request.app.state.database)
