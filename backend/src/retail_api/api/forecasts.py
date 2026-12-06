from collections.abc import Callable
from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Request, Response
from sqlalchemy.engine import Connection

from retail_api.accounts.schemas import ErrorResponse
from retail_api.forecasts.queries import accuracy_overview
from retail_api.forecasts.runs import commodity_demand, drivers, overview, run_by_id, series
from retail_api.forecasts.schemas import (
    CommodityDemand,
    ForecastAccuracy,
    ForecastDrivers,
    ForecastHorizon,
    ForecastOverview,
    ForecastRun,
    ForecastSeries,
)

router = APIRouter(
    prefix="/forecasts",
    tags=["Forecast Studio"],
    responses={
        401: {"model": ErrorResponse, "description": "Sign in required"},
        503: {"model": ErrorResponse, "description": "Forecast data temporarily unavailable"},
    },
)
Commodity = Annotated[str, Query(min_length=1, max_length=80)]
OptionalCommodity = Annotated[str | None, Query(min_length=1, max_length=80)]
Region = Annotated[str | None, Query(min_length=1, max_length=7)]


def read[T](request: Request, response: Response, load: Callable[[Connection], T]) -> T:
    response.headers["Cache-Control"] = "no-store"
    try:
        with request.app.state.database.connect() as db:
            return load(db)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    except RuntimeError as error:
        raise HTTPException(503, str(error)) from error


@router.get(
    "/accuracy",
    summary="Read purchase history and saved accuracy checks",
    description=(
        "Filters by commodity and store region. A selected check includes paired actual, "
        "candidate and seasonal baseline values for all evaluated horizons, or the requested "
        "horizon. An as_of date selects checks saved for its most recent complete Sunday. "
        "Only checks from the current transaction and product revisions are available."
    ),
)
def accuracy(
    request: Request,
    response: Response,
    commodity: OptionalCommodity = None,
    region: Region = None,
    check_id: UUID | None = None,
    horizon: ForecastHorizon | None = None,
    as_of: date | None = None,
) -> ForecastAccuracy:
    return read(
        request,
        response,
        lambda db: accuracy_overview(db, commodity, region, check_id, horizon, as_of),
    )


@router.get("/overview", summary="List available purchase history and saved runs for a scope")
def forecast_overview(
    request: Request,
    response: Response,
    commodity: OptionalCommodity = None,
    region: Region = None,
) -> ForecastOverview:
    return read(request, response, lambda db: overview(db, commodity, region))


@router.get(
    "/series",
    summary="Read separately labeled actual and forecast weeks",
    description=(
        "Returns the newest cutoff for the commodity and region unless as_of is supplied. "
        "An as_of date matches the saved run for its most recent Sunday. "
        "A run_id selects a specific saved run in this scope. An optional horizon selects one "
        "of the saved one- through four-week forecasts."
    ),
)
def forecast_series(
    request: Request,
    response: Response,
    commodity: Commodity,
    region: Region = None,
    horizon: ForecastHorizon | None = None,
    as_of: date | None = None,
    run_id: UUID | None = None,
) -> ForecastSeries:
    return read(request, response, lambda db: series(db, commodity, region, horizon, as_of, run_id))


@router.get(
    "/commodity-demand",
    summary="Rank recorded commodity units over the latest eight complete weeks",
)
def forecast_commodity_demand(
    request: Request, response: Response, region: Region = None
) -> CommodityDemand:
    return read(request, response, lambda db: commodity_demand(db, region))


def require_run(request: Request, response: Response, run_id: UUID) -> ForecastRun:
    run = read(request, response, lambda db: run_by_id(db, run_id))
    if run is None:
        raise HTTPException(404, "No saved forecast run for the current purchase data.")
    return run


@router.get("/runs/{id}", summary="Read a saved forecast and its rolling evaluation")
def forecast_run(request: Request, response: Response, id: UUID) -> ForecastRun:
    return require_run(request, response, id)


@router.get("/drivers", summary="Read the observed demand and calendar inputs for a saved forecast")
def forecast_drivers(
    request: Request, response: Response, commodity: Commodity, run_id: UUID
) -> ForecastDrivers:
    run = require_run(request, response, run_id)
    if run.commodity != commodity:
        raise HTTPException(404, "No saved forecast run for this commodity.")
    return drivers(run)
