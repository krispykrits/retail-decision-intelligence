"""Store forecast runs linked to their saved accuracy checks."""

import sqlalchemy as sa

from retail_api.forecasts.schema_v1 import accuracy_checks

metadata = sa.MetaData()
forecast_runs = sa.Table(
    "forecast_runs",
    metadata,
    sa.Column("id", sa.Uuid(), sa.ForeignKey(accuracy_checks.c.id), primary_key=True),
    sa.Column("as_of", sa.Date(), nullable=True),
    sa.Column("calendar_version", sa.String(64), nullable=True),
    sa.Column("prediction", sa.UnicodeText(), nullable=False),
)
sa.Index("ix_forecast_runs_cutoff", forecast_runs.c.as_of)
