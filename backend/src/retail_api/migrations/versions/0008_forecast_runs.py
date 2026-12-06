"""Persist demand forecast runs and their holiday calendar version."""

from alembic import op

from retail_api.forecasts.schema_v2 import metadata

revision = "0008_forecast_runs"
down_revision = "0007_external_calendar"
branch_labels = None
depends_on = None


def upgrade() -> None:
    metadata.create_all(op.get_bind(), checkfirst=False)


def downgrade() -> None:
    metadata.drop_all(op.get_bind(), checkfirst=False)
