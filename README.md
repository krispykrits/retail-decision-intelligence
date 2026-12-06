# Retail Decision Intelligence

Retail analytics for household shopping, spending and retention, and weekly commodity demand. The MVP includes searchable purchase records, additive CSV imports, a KPI dashboard, model evaluation, and holiday analysis.

[Open the Azure development app](https://rdi-dev-f5ea75-app.gentleflower-da498e1e.northcentralus.azurecontainerapps.io) · [API reference](https://rdi-dev-f5ea75-app.gentleflower-da498e1e.northcentralus.azurecontainerapps.io/api/v1/docs) · [Project backlog](https://github.com/krispykrits/retail-decision-intelligence/issues)

## Architecture

```mermaid
flowchart TD
    Analyst["Analyst or Administrator"] -->|HTTPS| Web
    OPM["Pinned OPM holiday archive"] -->|Calendar refresh| Web
    Web -->|Verification and reset email| SMTP["SMTP provider"]
    Training["Operator training CLI"] -->|Reads data and publishes scores and forecasts| SQL
    Training -->|Versioned customer model artifacts| Blob
    GitHub["GitHub Actions"] -->|PR checks publish image| Registry["GitHub Container Registry"]
    Registry -->|Verified image| Web
    Registry -->|Same image| Worker
    GitHub -->|Entra OIDC| Terraform["Terraform and SQL migrations"]
    Terraform -->|Deploys| Web
    Terraform -->|Deploys| Worker
    Terraform -->|Migrates| SQL
    Terraform -->|Remote state| Blob
    subgraph Azure["Azure development"]
        Web["Container App · React and FastAPI"]
        Worker["Container Apps Job · CSV import"]
        Queue["Storage Queue · import jobs"]
        Blob["Blob Storage · CSVs, artifacts, and Terraform state"]
        SQL["Azure SQL · retail data, accounts, imports, and forecasts"]
        Logs["Log Analytics"]

        Web -->|Managed identity · queries and writes| SQL
        Web -->|Stages CSVs| Blob
        Web -->|Enqueues imports| Queue
        Queue -->|Starts worker| Worker
        Blob -->|Supplies staged CSVs| Worker
        Worker -->|Managed identity · loads rows and records results| SQL
        Web -->|Application logs| Logs
        Worker -->|Job logs| Logs
    end
```

The app and import worker run in North Central US in separate Container Apps environments. They share a managed identity and one storage account. Azure SQL runs in West US 3.

## Run locally

Requires Python 3.12, Node.js 24, uv 0.13.6, and Make.

```bash
git clone https://github.com/krispykrits/retail-decision-intelligence.git
cd retail-decision-intelligence
make setup
make local-account
make migrate
make dev-api  # terminal 1
make dev-web  # terminal 2
```

`make local-account` prompts for your email, display name, and password. It creates a verified local Analyst and a gitignored `.env` with the SQLite path and signing secret. Sign in at [localhost:5173](http://localhost:5173). For local uploads, replace the sample email with the one you entered:

```bash
uv run --project backend --locked python -m retail_api.accounts.admin you@example.com
```

## MVP demo

1. **Sign in.** On the Azure app, register with an email you control, verify it from the email link, and sign in as an Analyst. Have a project Administrator run the upload portion using their own account. On a clean local database, use the account setup above.
2. **Check household 10.** Open **Household 360 → Purchase History**. Select the August–December last-seven-days preset and confirm the year. The table joins Households, Transactions, and Products and sorts by household, basket, purchase date, product, department, and commodity. Use **Change household** and search by another imported ID.
3. **Load and re-upload data.** In **Data Operations**, an Administrator imports the course-provided UTF-8 CSVs for **Households** and **Products** before **Transactions**. Keep the [supplied CSV headers](backend/src/retail_api/imports/csv_source.py). For an additive check, import a small batch of previously unseen rows with valid household and product IDs. Confirm the added count and find the new rows in Purchase History. Re-upload the same batch and confirm zero added rows and the skipped duplicate count. Use the local database for upload experiments if the shared demo is already populated.
4. **Compare KPIs and predictions.** Filter **Command Center** by date and region to compare net spend, units, and households with the prior period. In **Customer Intelligence**, open **Customer Value (CLV)** and **Retention & Churn** to review predicted net spend or inactivity risk alongside observed shopping activity.
5. **Review holidays and demand forecasts.** In **Customer Intelligence → External Factors**, inspect the source, observed holiday dates joined to purchases, and matched same-weekday comparisons. In **Demand Forecasts → Demand Outlook**, select a commodity, region, and saved run to compare recorded demand, the 1–4 week forecast, and its seasonal baseline. Use **Forecast Accuracy** to inspect held-out results.

Returns and adjustments remain signed in net spend and units. Product IDs identify SKUs because the source has no product names. Unknown household attributes stay unknown. Weekly forecasts use complete Monday–Sunday weeks derived from purchase dates.

## Prepare model evidence

Import the retail CSVs before training. Load the OPM calendar through **External Factors** as an Administrator or run the refresh command before training commodity forecasts.

```bash
uv run --project backend --locked python -m retail_api.external.refresh
uv run --project backend --locked --group ml python -m ml.customer_models.train \
  --artifact-dir ../rdi-model-artifacts
uv run --project backend --locked --group ml python -m ml.demand_forecasts.check \
  --commodity PRODUCE
```

Use `--dry-run` to evaluate customer models without publishing. For Azure, use `az login` and ODBC Driver 18, set `RDI_SQL_SERVER` and `RDI_SQL_DATABASE` to the app’s database, and replace `--artifact-dir` with `--artifact-container-url <private-blob-container-url>` for customer artifacts. Commodity forecasts and backtests are written to SQL. Use `--region CENTRAL` for a regional run or `--all-commodities` to run all commodities. Rerun after transaction or product imports so evidence matches the current data.

| Evidence | Evaluation |
| --- | --- |
| [CLV and churn](ml/customer_models/training.py) | CLV estimates 90-day net spend and is compared with the prior 90 days of spend. Churn estimates 60-day inactivity and is compared with the training churn rate. Both use historical cutoffs with fully observed outcomes and require held-out improvement before publishing predictions. |
| [Commodity demand](ml/demand_forecasts/backtest.py) | Ridge is selected per horizon when it beats the 52-week seasonal baseline on rolling-origin MAE. Accuracy reports MAE, WAPE, and sMAPE. Estimated ranges use historical errors. Scopes with insufficient history show observed data only. |
| Holiday context | U.S. federal observances for 2018–2020 are verified against a pinned archive and joined by purchase date. Nearby non-holiday weekdays provide a descriptive comparison. Promotions and seasonality can also affect demand. |

Sources: [OPM federal holiday schedules](https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/) and [pinned iCalendar archive](https://raw.githubusercontent.com/leahecole/convert-ics-to-csv/3a9c5c886e120135625d5d33743896621fecea08/holidays.ics).

<details>
<summary>Runtime training options</summary>

Pass `--model clv` or `--model churn` to train one customer model. Both training commands accept `--as-of YYYY-MM-DD`. The commodity command defaults to the latest complete week.

| Customer model flags | Defaults in the same order |
| --- | --- |
| `--clv-loss`, `--clv-learning-rate`, `--clv-max-iter`, `--clv-max-leaf-nodes` | `absolute_error`, `0.1`, `80`, `12` |
| `--clv-min-samples-leaf`, `--clv-l2-regularization`, `--clv-random-state` | `25`, `4.0`, `42` |
| `--churn-max-iter`, `--churn-c`, `--churn-tol`, `--churn-class-weight` | `1000`, `1.0`, `0.0001`, equal weights |

</details>

## Verify and deploy

```bash
make check  # contracts, lint, types, tests, and build
make smoke  # setup, checks, and local integration
```

Merge a PR with a passing CI gate to deploy its verified image to Azure development. The [Deploy development workflow](.github/workflows/deploy.yml) applies Terraform and pending migrations, then checks HTTPS and SQL readiness. To redeploy a previously verified digest from the deployment summary:

```bash
gh workflow run deploy.yml --ref main -f image='<verified-image-reference>'
```

Rollback keeps the database schema at its current version. Use an image compatible with that schema. Development is the only cloud environment.

**Cost and shutdown.** The web app scales to zero without requests, and the import job runs only when work is queued. Azure SQL requests the eligible serverless free offer and pauses when its monthly allowance is exhausted. Check subscription eligibility and usage in [Azure Cost Management](https://learn.microsoft.com/azure/cost-management-billing/costs/quick-acm-cost-analysis). Storage and log retention can still incur charges. After the review, finish queued imports and stop public traffic so compute can scale down. Retain or remove stored resources according to the project’s retention needs. [Container Apps billing](https://learn.microsoft.com/azure/container-apps/billing) · [Azure SQL free offer](https://learn.microsoft.com/azure/azure-sql/database/free-offer?view=azuresql)
