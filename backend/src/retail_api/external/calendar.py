"""Import the pinned archive of the OPM national holiday calendar."""

from datetime import UTC, date, datetime
from hashlib import sha256
from urllib.error import URLError
from urllib.request import urlopen

import sqlalchemy as sa
from sqlalchemy.engine import Connection, Engine

from retail_api.external.schema_v1 import calendar_source, holiday_calendar
from retail_api.external.schemas import CalendarSource, Holiday

SOURCE_URL = "https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/"
ARCHIVE_COMMIT = "3a9c5c886e120135625d5d33743896621fecea08"
DOWNLOAD_URL = (
    f"https://raw.githubusercontent.com/leahecole/convert-ics-to-csv/{ARCHIVE_COMMIT}/holidays.ics"
)
VERSION = "16ba19ae61b6f1f274ea8d691283d90a5a56a42e21f606e137054f5a0d860115"
VERIFIED_YEARS = (2018, 2019, 2020)
MAX_BYTES = 256 * 1024
SOURCE_ID = 1


class CalendarDownloadError(Exception):
    pass


def parse_calendar(raw: bytes) -> list[Holiday]:
    if sha256(raw).hexdigest() != VERSION:
        raise CalendarDownloadError("Holiday archive did not match its expected digest.")
    events: list[Holiday] = []
    for block in raw.decode("utf-8").split("BEGIN:VEVENT")[1:]:
        # This pinned export uses date-only DTSTART and a single SUMMARY per event.
        fields = dict(
            line.split(":", 1)
            for line in block.splitlines()
            if line.startswith(("DTSTART:", "SUMMARY:"))
        )
        day = date.fromisoformat(fields["DTSTART"])
        name = fields["SUMMARY"]
        if day.year in VERIFIED_YEARS and name != "Inauguration Day":
            events.append(Holiday(date=day, name=name))
    if len(events) != 30 or len({item.date for item in events}) != len(events):
        raise CalendarDownloadError("Holiday archive did not contain the verified schedules.")
    return sorted(events, key=lambda item: item.date)


def download() -> bytes:
    try:
        with urlopen(DOWNLOAD_URL, timeout=8) as response:
            payload = bytes(response.read(MAX_BYTES + 1))
    except (URLError, OSError) as error:
        raise CalendarDownloadError("Could not download the holiday archive.") from error
    if len(payload) > MAX_BYTES:
        raise CalendarDownloadError("Holiday archive exceeded the download size limit.")
    return payload


def read_source(db: Connection) -> CalendarSource:
    row = db.execute(
        sa.select(calendar_source).where(calendar_source.c.id == SOURCE_ID)
    ).one_or_none()
    version = row.version if row else None
    failed = row is not None and row.failed
    return CalendarSource(
        name="U.S. Office of Personnel Management federal holiday calendar",
        source_url=SOURCE_URL,
        download_url=DOWNLOAD_URL,
        license="U.S. government schedule facts (public domain in the U.S.)",
        version=version,
        retrieved_at=row.retrieved_at.replace(tzinfo=UTC) if row and row.retrieved_at else None,
        attempted_at=row.attempted_at.replace(tzinfo=UTC) if row and row.attempted_at else None,
        status="unavailable" if version is None else "stale" if failed else "available",
        covered_years=list(VERIFIED_YEARS) if version == VERSION else [],
    )


def read_holidays(
    db: Connection,
    source: CalendarSource,
    first: date | None = None,
    last: date | None = None,
) -> list[Holiday]:
    if source.version is None:
        return []
    statement = sa.select(holiday_calendar.c.date, holiday_calendar.c.name).where(
        holiday_calendar.c.version == source.version
    )
    if first:
        statement = statement.where(holiday_calendar.c.date >= first)
    if last:
        statement = statement.where(holiday_calendar.c.date <= last)
    return [
        Holiday(date=day, name=name)
        for day, name in db.execute(statement.order_by(holiday_calendar.c.date))
    ]


def uncovered_years(first: date | None, last: date | None, source: CalendarSource) -> list[int]:
    if first is None or last is None:
        return []
    return [year for year in range(first.year, last.year + 1) if year not in source.covered_years]


def refresh(engine: Engine) -> CalendarSource:
    started = datetime.now(UTC).replace(tzinfo=None)
    events: list[Holiday] | None = None
    try:
        events = parse_calendar(download())
    except CalendarDownloadError:
        pass
    with engine.begin() as db:
        existing = (
            sa.select(calendar_source.c.id)
            .where(calendar_source.c.id == SOURCE_ID)
            .with_hint(calendar_source, "WITH (UPDLOCK, HOLDLOCK)", dialect_name="mssql")
        )
        # Initialize under the refresh identity. Lock the key range on SQL Server so
        # simultaneous first refreshes cannot both insert the singleton.
        db.execute(
            calendar_source.insert().from_select(
                ["id", "failed"],
                sa.select(sa.literal(SOURCE_ID), sa.literal(False)).where(~existing.exists()),
            )
        )
        updated = db.execute(
            calendar_source.update()
            .where(
                calendar_source.c.id == SOURCE_ID,
                sa.or_(
                    calendar_source.c.attempted_at.is_(None),
                    calendar_source.c.attempted_at <= started,
                ),
            )
            .values(attempted_at=started, failed=events is None)
        )
        current = read_source(db)
        if updated.rowcount == 1 and events is not None:
            if current.version != VERSION:
                db.execute(holiday_calendar.delete())
                db.execute(
                    holiday_calendar.insert(),
                    [{**event.model_dump(), "version": VERSION} for event in events],
                )
            db.execute(
                calendar_source.update()
                .where(calendar_source.c.id == SOURCE_ID)
                .values(version=VERSION, retrieved_at=datetime.now(UTC).replace(tzinfo=None))
            )
        return read_source(db)
