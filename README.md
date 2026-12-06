# Retail Decision Intelligence

Retail analytics for understanding customer behavior, merchandise performance,
shopping baskets, and demand. The current foundation provides workspace navigation
and API/database connectivity.

## Development

Requires Python 3.12, Node.js 24, uv 0.13.6, and Make.

```bash
make setup
make local-account
uv run --project backend python -m retail_api.accounts.admin 'you@example.com'  # optional: promote to Administrator
make migrate
make dev-api  # terminal 1
make dev-web  # terminal 2
```

Web: http://localhost:5173 · API docs: http://127.0.0.1:8000/api/v1/docs.

Environments: **local** uses the commands above; **development** deploys from
`main` after CI passes. No staging or production environment is configured.

Rollback: run **Deploy development** from `main` with the previous image reference
shown in the deployment summary. Migrations are not downgraded; the selected image
must support the current database schema.

## Checks

```bash
make check      # contracts, lint, types, tests, build
make format     # format code
make contracts  # regenerate API types after API changes
```

## Household 360

Open **Household 360**, then select **Profile & Summary** to inspect imported
household attributes and observed shopping activity. Both household views share
**Change household** and retain the selected household, dates, region, and date
preset when navigating. Missing demographic values display as **Unknown**.

Authenticated `GET /api/v1/households/{id}/summary` and `/trends` accept the same
scope as purchase history. Net spend and units retain negative adjustments;
baskets count distinct matching basket IDs. Recency measures days since the last
matching recorded transaction through the effective observation end, rather than
today. Frequency is matching baskets divided by selected calendar days, times
seven. The observation window is clipped to imported transaction date bounds
across all households and regions; the August–December preset counts only its
selected days. These bounds do not guarantee complete source coverage.

Responses include effective windows, denominators, source revisions, and metric
definitions. Monthly trends include zero-activity months inside the window and
link to matching purchase records. A basket spanning months counts in each month
but only once in the whole-window summary. With no matching records, totals are
zero and recency is unavailable; frequency is unavailable without an observation
window. All activity is observed, with no inferred demographic claims.

## Customer model training and evaluation

For local training, set the database in the repo-root `.env`:

```dotenv
RDI_DATABASE_URL=sqlite+pysqlite:///./retail.db
```

Use the same SQLite file as the app. Run `make migrate` and import the retail
datasets before training. `make local-account` can set up the database entry
and signing secret when you need to sign in locally.

```bash
# Evaluate both models and print held-out metrics.
uv run --project backend --locked --group ml python -m ml.customer_models.train --dry-run

# Publish evaluations and validated scores.
uv run --project backend --locked --group ml python -m ml.customer_models.train \
  --artifact-dir ../rdi-model-artifacts
```

For Azure SQL, set `RDI_SQL_SERVER=<server>.database.windows.net` and
`RDI_SQL_DATABASE=<database>` instead. For publication, use
`--artifact-container-url <private-blob-container-url>` in place of
`--artifact-dir`.

Use `--model clv` or `--model churn` to train one model. `--as-of YYYY-MM-DD`
defaults to the latest imported date. Rerun after imports to refresh stale scores.

View published evidence in the signed-in API docs at
`/api/v1/customers/models/{model}/evaluation`.

### Runtime hyperparameters

Pass overrides as CLI flags. Each run records the effective values.

| Flag | Default | Controls |
| --- | --- | --- |
| `--clv-loss` | `absolute_error` | Loss function. Also accepts `squared_error`. |
| `--clv-learning-rate` | `0.1` | Boosting step size. |
| `--clv-max-iter` | `80` | Maximum boosting iterations. |
| `--clv-max-leaf-nodes` | `12` | Maximum leaves per tree. |
| `--clv-min-samples-leaf` | `25` | Minimum samples per leaf. |
| `--clv-l2-regularization` | `4.0` | L2 regularization strength. |
| `--clv-random-state` | `42` | Estimator seed. |
| `--churn-max-iter` | `1000` | Solver iteration limit. |
| `--churn-c` | `1.0` | Inverse regularization strength. |
| `--churn-tol` | `0.0001` | Solver convergence tolerance. |
| `--churn-class-weight` | Equal weights | Pass `balanced` to weight classes by inverse frequency. |

## Commodity forecast training

Run `make migrate`, import the retail datasets, and use the same database as the
app. Import the [OPM holiday calendar](docs/external-calendar.md) to include
holiday inputs.

```bash
uv run --project backend --locked --group ml python -m ml.demand_forecasts.check \
  --commodity PRODUCE --region CENTRAL
```

Omit `--region` for an all-regions forecast. Use `--all-commodities` instead
of `--commodity` to train every commodity, or pass `--as-of YYYY-MM-DD` for a
historical cutoff. The command saves 1–4 week forecasts and their backtest
results to SQL. Rerun after transaction or product imports. See the
[demand forecast API](docs/demand-forecast-api.md) for results and accuracy.

## Container

```bash
docker build -t rdi .
docker run --rm -p 8000:8000 rdi
python scripts/smoke_deployment.py http://127.0.0.1:8000
```

## Architecture

```mermaid
flowchart TD
    Browser["Analyst browser"] -->|HTTPS| App
    Terraform["Terraform"] -.->|provisions| Azure
    Terraform -->|remote state| State
    subgraph Azure["Azure: one resource group"]
        App["Container App: React + FastAPI"] -->|managed identity| SQL["Azure SQL: retail"]
        App -->|logs| Logs["Log Analytics"]
        State["Blob Storage: Terraform state"]
    end
```

App, logs, and state: North Central US. SQL: West US 3.
