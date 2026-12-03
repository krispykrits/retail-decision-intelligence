"""Storage for the imported holiday calendar and its refresh status."""

import sqlalchemy as sa

from retail_api.imports.schema_v1 import precise_timestamp

metadata = sa.MetaData()
calendar_source = sa.Table(
    "external_calendar_source",
    metadata,
    sa.Column("id", sa.Integer(), primary_key=True, autoincrement=False),
    sa.Column("version", sa.String(64), nullable=True),
    sa.Column("retrieved_at", precise_timestamp, nullable=True),
    sa.Column("attempted_at", precise_timestamp, nullable=True),
    sa.Column("failed", sa.Boolean(), nullable=False),
)
holiday_calendar = sa.Table(
    "holiday_calendar",
    metadata,
    sa.Column("date", sa.Date(), primary_key=True),
    sa.Column("name", sa.Unicode(100), nullable=False),
    sa.Column("version", sa.String(64), nullable=False),
)
