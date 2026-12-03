from collections.abc import Iterator
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response

from retail_api.accounts.schemas import ErrorResponse
from retail_api.households.queries import AmbiguousHousehold, HouseholdNotFound, HouseholdReads
from retail_api.households.schemas import (
    ASSIGNMENT_DEFAULT_ID,
    HistoryFilters,
    HouseholdProfile,
    PurchaseHistory,
)

router = APIRouter(
    prefix="/households",
    tags=["Households"],
    responses={
        401: {"model": ErrorResponse, "description": "Sign in required"},
        404: {"model": ErrorResponse, "description": "Household not found"},
        409: {"model": ErrorResponse, "description": "An exact household ID is required"},
        503: {"model": ErrorResponse, "description": "Household data temporarily unavailable"},
    },
)

HouseholdID = Annotated[
    str,
    Path(
        min_length=1,
        max_length=32,
        pattern=r"^[0-9]+$",
        examples=[ASSIGNMENT_DEFAULT_ID, "0010"],
        description=(
            "Exact imported ID, including leading zeroes. Unpadded input matches a padded ID "
            "if it has no exact match and exactly one padded candidate exists. The assignment "
            "initial view requests household 10."
        ),
    ),
]


def read_households(request: Request, response: Response) -> Iterator[HouseholdReads]:
    response.headers["Cache-Control"] = "no-store"
    with request.app.state.database.connect() as db:
        reads = HouseholdReads(db)
        try:
            yield reads
        except HouseholdNotFound as error:
            raise HTTPException(404, "Household not found.") from error
        except AmbiguousHousehold as error:
            raise HTTPException(
                409, "Enter the full household ID with its leading zeroes."
            ) from error
        if reads.source_changed():
            raise HTTPException(503, "Source data changed while loading. Please retry.")


Households = Annotated[HouseholdReads, Depends(read_households, scope="function")]


@router.get("/{id}", summary="Read a household’s imported demographics and purchase counts")
def profile(id: HouseholdID, households: Households) -> HouseholdProfile:
    return households.profile(id)


@router.get(
    "/{id}/transactions",
    summary="Read a household’s joined purchase history in assignment order",
    description=(
        "Without filters, returns all dates. The optional August–December preset uses purchase "
        "dates for the selected year. Explicit date and region filters further narrow the results."
    ),
)
def purchase_history(
    id: HouseholdID, households: Households, filters: Annotated[HistoryFilters, Query()]
) -> PurchaseHistory:
    return households.history(id, filters)
