# Demand forecast API

The API returns signed weekly commodity units, including returns and adjustments. Monday–Sunday ISO weeks come from the purchase date, which determines the week when imported week or year fields disagree. Only complete weeks enter a run. A recorded week with no lines for the commodity contributes zero. A week with no records in the selected region is missing and prevents a forecast. Regional and all-region runs are evaluated independently.

| Endpoint | Result |
| --- | --- |
| `GET /api/v1/forecasts/overview` | Commodity and region choices, coverage, and saved runs for the selected scope |
| `GET /api/v1/forecasts/commodity-demand?region=CENTRAL` | Net units by commodity for the latest eight complete weeks |
| `GET /api/v1/forecasts/series?commodity=PRODUCE&region=CENTRAL&horizon=4&as_of=2020-08-09` | Actual weeks through the saved cutoff, a separate forecast series, and the reason if no forecast qualifies |
| `GET /api/v1/forecasts/accuracy?commodity=PRODUCE&region=CENTRAL&horizon=4&as_of=2020-08-09` | Rolling backtest points, residuals, and candidate and baseline errors. Use `check_id` to select a specific saved check |
| `GET /api/v1/forecasts/runs/{id}` | Saved cutoff, data versions, forecasts, and evaluation |
| `GET /api/v1/forecasts/drivers?commodity=PRODUCE&run_id={id}` | Recent demand, seasonal reference week, and covered OPM observances for each target week |

Omit `region` for all regions. The `as_of` filter matches a saved run for the Sunday on or before the supplied date. Use `run_id` on the series endpoint to select an exact saved run. Otherwise, the series uses the newest saved cutoff when the date is omitted. A transaction or product revision invalidates older results. Holiday provenance records the pinned calendar version used by the run.

Run migrations, then run a forecast against the database the API reads. If OPM coverage is available, import it using the [external calendar API](external-calendar.md) before training.

```bash
uv run --project backend --locked --group ml python -m ml.demand_forecasts.check --commodity PRODUCE
```

Use `--region CENTRAL` and/or `--as-of YYYY-MM-DD` for a narrower run, or `--all-commodities` instead of `--commodity` to process all categories for one region selection.

The seasonal baseline uses units from 52 weeks earlier. Ridge uses recent weekly demand, ISO week position, and the count of OPM observances for fully covered target weeks. Calendar coverage is a separate input so an uncovered week can be distinguished from a verified week with zero holidays. These inputs describe the model and do not measure causal effects.

Each rolling backtest fits only on outcomes available by its cutoff and evaluates a later week. The same 12–26 evaluation weeks are used for each model within a horizon. Ridge is selected for a future horizon only when its MAE beats the seasonal baseline. WAPE is unavailable when the sum of absolute actuals is zero. An actual and prediction that are both zero contribute zero to sMAPE. The displayed range is the forecast plus or minus the empirical 80th percentile of absolute backtest errors for the selected model, a historical error reference rather than a coverage guarantee.
