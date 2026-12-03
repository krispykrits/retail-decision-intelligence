from datetime import date as Date
from datetime import datetime
from decimal import Decimal
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from retail_api.dashboard.schemas import Region

MAX_IMPACT_DAYS = 1096


class DateFilters(BaseModel):
    model_config = ConfigDict(extra="forbid")

    from_date: Date | None = None
    to_date: Date | None = None

    @model_validator(mode="after")
    def validate_order(self) -> Self:
        if self.from_date and self.to_date and self.from_date > self.to_date:
            raise ValueError("Start date must be on or before end date.")
        return self


class ImpactFilters(DateFilters):
    metric: Literal["units", "spend"] = "units"
    commodity: str | None = Field(default=None, min_length=1, max_length=80)
    department: str | None = Field(default=None, min_length=1, max_length=80)
    region: Region | None = None
    window: int = Field(default=3, ge=0, le=3, description="Calendar days before and after.")


class CalendarSource(BaseModel):
    name: str
    source_url: str
    download_url: str
    license: str
    format: Literal["iCalendar 2.0"] = "iCalendar 2.0"
    version: str | None
    retrieved_at: datetime | None
    attempted_at: datetime | None
    status: Literal["available", "stale", "unavailable"]
    covered_years: list[int]


class Holiday(BaseModel):
    date: Date
    name: str


class HolidayList(BaseModel):
    holidays: list[Holiday]
    uncovered_years: list[int]


class DailyDemand(BaseModel):
    date: Date
    value: Decimal
    holiday: str | None


class MatchedDay(BaseModel):
    date: Date
    observed: Decimal
    comparison_dates: list[Date]
    baseline: Decimal


class Comparison(BaseModel):
    observed_daily_average: Decimal
    baseline_daily_average: Decimal
    difference: Decimal
    percent_difference: Decimal | None


class HolidayComparison(BaseModel):
    holiday: Holiday
    matched_days: list[MatchedDay]
    comparison: Comparison | None


class ExternalImpact(BaseModel):
    status: Literal["available", "unavailable", "insufficient_data"]
    source: CalendarSource
    from_date: Date | None
    to_date: Date | None
    uncovered_years: list[int]
    comparisons: list[HolidayComparison]
    comparison: Comparison | None
    matched_holidays: int
    daily: list[DailyDemand]
    caveats: list[str]
