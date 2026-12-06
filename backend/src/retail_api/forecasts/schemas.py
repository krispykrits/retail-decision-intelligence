from datetime import date, datetime
from enum import IntEnum
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from retail_api.external.schemas import Holiday

CheckStatus = Literal["completed", "insufficient_history", "failed"]


class PurchaseCoverage(BaseModel):
    first_purchase: date | None
    last_purchase: date | None
    first_complete_week: date | None
    last_complete_week_end: date | None
    complete_weeks: int
    weeks_with_purchases: int


class ObservedWeek(BaseModel):
    week_start: date
    units: int


class AccuracyPoint(BaseModel):
    week_start: date
    forecast_cutoff: date
    actual: int
    forecast: float
    baseline: int
    residual: float | None = None


class HorizonAccuracy(BaseModel):
    horizon: int
    average_miss: float
    baseline_average_miss: float
    overall_error_percent: float | None
    baseline_overall_error_percent: float | None
    symmetric_error_percent: float
    baseline_symmetric_error_percent: float
    weeks_tested: int
    first_training_week: date
    last_training_week_end: date
    training_samples_min: int
    training_samples_max: int
    points: list[AccuracyPoint]


class AccuracyEvidence(BaseModel):
    status: CheckStatus
    reason: str
    horizons: list[HorizonAccuracy] = Field(default_factory=list)


class AccuracyCheck(BaseModel):
    id: UUID
    checked_at: datetime
    status: CheckStatus


class AccuracyResult(AccuracyCheck):
    model_version: str
    transaction_version: int
    product_version: int
    evidence: AccuracyEvidence


class ForecastAccuracy(BaseModel):
    commodities: list[str]
    regions: list[str]
    commodity: str | None
    region: str | None
    coverage: PurchaseCoverage
    observed: list[ObservedWeek]
    checks: list[AccuracyCheck]
    selected: AccuracyResult | None


class ForecastHorizon(IntEnum):
    ONE = 1
    TWO = 2
    THREE = 3
    FOUR = 4


ForecastModel = Literal["ridge", "seasonal_naive"]


class ForecastInputs(BaseModel):
    last_week_units: int
    trailing_four_week_average: float
    seasonal_reference_week: date
    seasonal_reference_units: int
    holiday_calendar_covered: bool
    holidays: list[Holiday]


class ForecastWeek(BaseModel):
    horizon: ForecastHorizon
    week_start: date
    forecast: float
    model: ForecastModel
    average_miss: float
    baseline_average_miss: float
    lower: float
    upper: float


class ForecastPoint(ForecastWeek):
    inputs: ForecastInputs


class ForecastProjection(BaseModel):
    coverage: PurchaseCoverage
    points: list[ForecastPoint] = Field(default_factory=list)


class ForecastRunSummary(AccuracyCheck):
    as_of: date | None
    commodity: str
    region: str | None
    model_version: str
    transaction_version: int
    product_version: int
    calendar_version: str | None


class ForecastRun(ForecastRunSummary):
    projection: ForecastProjection
    evaluation: AccuracyEvidence


class ForecastOverview(BaseModel):
    commodities: list[str]
    regions: list[str]
    commodity: str | None
    region: str | None
    coverage: PurchaseCoverage
    runs: list[ForecastRunSummary]


class ForecastSeries(BaseModel):
    commodity: str
    region: str | None
    as_of: date | None
    horizon: ForecastHorizon | None
    run: ForecastRunSummary | None
    reason: str
    observed: list[ObservedWeek]
    forecast: list[ForecastWeek]


class ForecastDriverRow(BaseModel):
    week_start: date
    horizon: ForecastHorizon
    model: ForecastModel
    inputs: ForecastInputs


class ForecastDrivers(BaseModel):
    run: ForecastRunSummary
    weeks: list[ForecastDriverRow]


class CommodityDemandRow(BaseModel):
    commodity: str
    units: int


class CommodityDemand(BaseModel):
    from_date: date | None
    to_date: date | None
    items: list[CommodityDemandRow]
