from datetime import date
from decimal import Decimal
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from retail_api.dashboard.schemas import Region

ASSIGNMENT_DEFAULT_ID = "10"


class PurchaseScope(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start: date | None = None
    end: date | None = None
    region: Region | None = None
    preset: Literal["aug_dec_last_seven_days"] | None = Field(
        default=None,
        description="The final seven calendar dates of each month from August through December.",
    )
    year: int | None = Field(default=None, ge=1, le=9999)

    @model_validator(mode="after")
    def validate_window(self) -> Self:
        if (self.preset is None) != (self.year is None):
            raise ValueError("Select both the preset and a calendar year.")
        if self.start and self.end and self.start > self.end:
            raise ValueError("Start date must be on or before end date.")
        return self


class HistoryFilters(PurchaseScope):
    page: int = Field(default=1, ge=1, le=10_000_000)
    page_size: int = Field(default=50, ge=1, le=200)
    sort: Literal["assignment"] = Field(
        default="assignment",
        description=(
            "Ascending household ID, basket ID, purchase date, product ID, "
            "department, commodity, then internal line ID."
        ),
    )


class ChooserCriteria(PurchaseScope):
    id: str | None = Field(default=None, pattern=r"^[0-9]{1,32}$")
    activity: Literal["with_purchases", "without_purchases", "all"] = "with_purchases"
    loyalty: Literal["Y", "N"] | None = None
    min_spend: Decimal | None = Field(default=None, max_digits=18, decimal_places=4)
    min_baskets: int | None = Field(default=None, ge=0, le=2**31 - 1)
    purchased_since: date | None = None
    age_range: str | None = Field(default=None, min_length=1, max_length=80)
    income_range: str | None = Field(default=None, min_length=1, max_length=80)
    household_size: str | None = Field(default=None, min_length=1, max_length=80)


class ChooserFilters(ChooserCriteria):
    sort: Literal["household_id", "loyalty_flag", "last_purchase", "basket_count", "net_spend"] = (
        "household_id"
    )
    direction: Literal["asc", "desc"] = "asc"
    page: int = Field(default=1, ge=1, le=10_000_000)
    page_size: int = Field(default=5, ge=1, le=100)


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


class PurchaseSummary(BaseModel):
    household_id: str
    counts: HistoryCounts


class PurchaseRows(BaseModel):
    household_id: str
    rows: list[PurchaseLine]


class PurchaseHistory(PurchaseRows):
    filters: HistoryFilters
    counts: HistoryCounts


class HouseholdChoice(BaseModel):
    household_id: str
    loyalty_flag: Literal["Y", "N", "Unknown"]
    last_purchase: date | None
    basket_count: int
    net_spend: Decimal


class ChooserOptions(BaseModel):
    age_range: list[str]
    income_range: list[str]
    household_size: list[str]


class ChooserSummary(BaseModel):
    with_purchases: int
    without_purchases: int
    result_count: int
    options: ChooserOptions


class HouseholdChoices(BaseModel):
    rows: list[HouseholdChoice]


class ObservationWindow(BaseModel):
    start: date
    end: date


class HouseholdEvidence(BaseModel):
    filters: PurchaseScope
    windows: list[ObservationWindow]
    observation_days: int = Field(
        description="Selected calendar days within imported data coverage."
    )
    as_of: date | None
    source_first_date: date | None
    source_last_date: date | None
    source_versions: DataVersions
    source_tables: list[str] = ["households", "transactions", "products"]
    definitions: dict[str, str] = {
        "net_spend": "Sum of signed spend on matching transaction lines, including adjustments.",
        "net_units": "Sum of signed units on matching transaction lines, including adjustments.",
        "baskets": "Distinct basket IDs across all matching lines, including adjustments.",
        "recency": "Calendar days from the last matching recorded transaction to as_of.",
        "frequency": "Matching baskets divided by observation_days, multiplied by seven.",
        "coverage": (
            "Imported transaction date bounds across all households and regions; "
            "gaps are not proof of complete source coverage."
        ),
        "trend_baskets": (
            "Baskets are distinct within each month. A basket spanning months "
            "counts once in each month, and once in the whole-window summary."
        ),
    }


class HouseholdSummary(BaseModel):
    household_id: str
    counts: HistoryCounts
    recency_days: int | None
    baskets_per_week: Decimal | None
    evidence: HouseholdEvidence


class HouseholdTrendBucket(BaseModel):
    start: date
    end: date
    observation_days: int
    counts: HistoryCounts


class HouseholdTrends(BaseModel):
    household_id: str
    grain: Literal["month"] = "month"
    buckets: list[HouseholdTrendBucket]
    evidence: HouseholdEvidence
