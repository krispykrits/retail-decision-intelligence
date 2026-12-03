from datetime import date
from decimal import Decimal
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from retail_api.dashboard.schemas import Region

ASSIGNMENT_DEFAULT_ID = "10"


class HistoryFilters(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start: date | None = None
    end: date | None = None
    region: Region | None = None
    preset: Literal["aug_dec_last_seven_days"] | None = Field(
        default=None,
        description="The final seven calendar dates of each month from August through December.",
    )
    year: int | None = Field(default=None, ge=1, le=9999)
    page: int = Field(default=1, ge=1, le=10_000_000)
    page_size: int = Field(default=50, ge=1, le=200)
    sort: Literal["assignment"] = Field(
        default="assignment",
        description=(
            "Ascending household ID, basket ID, purchase date, product ID, "
            "department, commodity, then internal line ID."
        ),
    )

    @model_validator(mode="after")
    def validate_window(self) -> Self:
        if (self.preset is None) != (self.year is None):
            raise ValueError("Select both the preset and a calendar year.")
        if self.start and self.end and self.start > self.end:
            raise ValueError("Start date must be on or before end date.")
        return self


class DataVersions(BaseModel):
    households: int
    transactions: int
    products: int


class HistoryCounts(BaseModel):
    result_count: int
    basket_count: int
    net_spend: Decimal = Field(description="Signed spend across all matching lines.")
    net_units: int = Field(description="Signed units across all matching lines.")
    first_purchase_date: date | None
    last_purchase_date: date | None


class HouseholdProfile(BaseModel):
    household_id: str = Field(description="Household identifier as stored in the source.")
    loyalty_flag: Literal["Y", "N", "Unknown"]
    age_range: str
    marital_status: str
    income_range: str
    homeowner: str
    household_composition: str
    household_size: str
    children: str
    counts: HistoryCounts
    source: DataVersions


class PurchaseLine(BaseModel):
    line_id: int = Field(description="Internal tiebreaker for identical source sort keys.")
    household_id: str
    basket_id: str
    purchase_date: date
    product_id: str
    department: str
    commodity: str
    brand_type: str
    natural_organic_flag: Literal["Y", "N"]
    store_region: Region
    spend: Decimal = Field(description="Signed recorded spend, including refunds.")
    units: int = Field(description="Signed recorded units, including adjustments.")
    week_number: int
    year: int


class PurchaseHistory(BaseModel):
    household_id: str
    filters: HistoryFilters
    counts: HistoryCounts
    source: DataVersions
    rows: list[PurchaseLine]
