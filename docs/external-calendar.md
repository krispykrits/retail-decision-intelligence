# External calendar API

The U.S. Office of Personnel Management (OPM) federal holiday schedules supply nationwide observed dates for 2018–2020, the years covered by the supplied retail transactions. The app retrieves the original iCalendar export from a pinned public archive and checks its SHA-256 before loading the 30 verified events. The schedule facts are U.S. government work in the public domain. Coverage outside those three years is unavailable.

- [Published OPM schedules](https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/)
- [Pinned iCalendar export](https://raw.githubusercontent.com/leahecole/convert-ics-to-csv/3a9c5c886e120135625d5d33743896621fecea08/holidays.ics)

Apply database migrations, then call `POST /api/v1/admin/external/refresh` with an administrator session and CSRF token. The same import can run from the repository root with the intended database configured.

```bash
uv run --project backend --locked python -m retail_api.external.refresh
```

Refreshing identical data does not duplicate events. A failed refresh leaves the last successful calendar in place and marks it stale. The source endpoint reports the archive URL, digest, coverage, and retrieval and attempt times.

| Endpoint | Result |
|---|---|
| `GET /api/v1/external/commodities` | Imported commodity names for filtering |
| `GET /api/v1/external/sources` | Source provenance, status and years covered |
| `GET /api/v1/external/holidays?from_date=2018-08-17&to_date=2020-08-15` | Dated holidays and uncovered years |
| `GET /api/v1/external/impact?from_date=2018-08-17&to_date=2020-08-15&commodity=PRODUCE&metric=units&window=3` | Daily recorded values, holiday markers, matched dates and differences |

The impact endpoint joins calendar dates to recorded purchase dates. The window includes the holiday and zero to three calendar days on either side. It compares each day with the nearest recorded non-holiday-window day two, three, or four weeks away on each side, when available. Controls must share the weekday and calendar year and fall within the requested date range. A holiday contributes to the comparison when every day in its window has recorded activity and at least one control. The response lists the control dates so the calculation can be reproduced.

`metric=units` and `metric=spend` use signed recorded values. Optional region, department, and commodity filters apply to the comparison. A day with activity in scope and no matching commodity lines counts as zero for that commodity. A day with no transaction records in the selected region is missing. Percent differences are unavailable when average baseline demand is zero or negative. Results describe associations and do not establish causality. Seasonal patterns, promotions and other factors can affect both periods.
