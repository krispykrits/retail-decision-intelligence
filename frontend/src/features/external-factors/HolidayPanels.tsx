import { useState } from 'react'
import { useSession } from '../../auth/session'
import { refreshExternalCalendar } from '../../api/externalFactors'
import type { CalendarSource, ExternalImpact, ExternalMetric } from '../../api/externalFactors'
import { DataTable } from '../../components/DataTable'
import { Panel, PanelHeading } from '../../components/Panel'
import { dateLabel, numberLabel } from '../../lib/format'

import { measureFormat } from './measureFormat'

const changes = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
})
function changeLabel(value: string | null | undefined) {
  return value == null ? '—' : `${changes.format(Number(value))}%`
}

export function HolidaySummary({ data }: { data: ExternalImpact }) {
  const { source, from_date: from, to_date: to, daily, matched_holidays: matched } = data
  return (
    <Panel aria-labelledby="holiday-overview">
      <PanelHeading
        id="holiday-overview"
        title="Holiday analysis"
        icon="calendar"
        className="relative"
      >
        See when the calendar was retrieved and how much recorded activity could be compared.
      </PanelHeading>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          [
            'Federal holiday calendar',
            source.status === 'stale'
              ? 'Last verified calendar'
              : source.status === 'available'
                ? 'Available'
                : 'Unavailable',
            source.retrieved_at && `Retrieved ${dateLabel(source.retrieved_at)}`,
          ],
          [
            'Analysis dates',
            from && to ? `${dateLabel(from)} – ${dateLabel(to)}` : 'Unavailable',
            null,
          ],
          ['Days with records', numberLabel(daily.length), null],
          [
            'Holidays matched',
            numberLabel(matched),
            `${numberLabel(data.comparisons.length)} observances in range`,
          ],
        ].map(([title, value, note]) => (
          <div key={title} className="rounded-xl border border-line bg-canvas p-3">
            <dt className="text-xs font-semibold text-muted">{title}</dt>
            <dd className="mt-1 font-semibold">{value}</dd>
            {note && <dd className="mt-1 text-xs text-muted">{note}</dd>}
          </div>
        ))}
      </dl>
      {source.status === 'stale' && (
        <p className="mt-3 text-sm text-muted">
          The last refresh failed. Results use the last verified calendar.
        </p>
      )}
      {source.status !== 'unavailable' && data.uncovered_years.length > 0 && (
        <p className="mt-3 text-sm text-muted">
          Calendar coverage is missing for {data.uncovered_years.join(', ')}.
        </p>
      )}
    </Panel>
  )
}

export function HolidayComparisons({
  data,
  metric,
}: {
  data: ExternalImpact
  metric: ExternalMetric
}) {
  const format = measureFormat(metric)
  const comparison = data.comparison
  const summary = comparison && [
    ['Holiday window', format(comparison.observed_daily_average)],
    ['Matched weekdays', format(comparison.baseline_daily_average)],
    ['Difference', format(comparison.difference)],
  ]

  return (
    <Panel aria-labelledby="holiday-comparison">
      <PanelHeading
        id="holiday-comparison"
        title="Holiday vs. non-holiday comparison"
        icon="checklist"
        className="relative"
      >
        The average per day across holiday windows with enough recorded data and their matched
        weekdays.
      </PanelHeading>
      {summary ? (
        <>
          <p className="mt-2 text-sm text-muted">
            Average daily {metric === 'spend' ? 'net spend' : 'net units sold'}.
          </p>
          <dl className="mt-3 divide-y divide-line text-sm">
            {summary.map(([title, value]) => (
              <div key={title} className="flex justify-between gap-3 py-2">
                <dt className="text-muted">{title}</dt>
                <dd className="font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-3 py-2">
              <dt className="text-muted">Percent difference</dt>
              <dd className="font-semibold tabular-nums">
                {changeLabel(comparison.percent_difference)}
              </dd>
            </div>
          </dl>
          {comparison.percent_difference == null && (
            <p className="text-xs text-muted">
              A percent difference requires a positive matched average.
            </p>
          )}
        </>
      ) : (
        <p className="mt-3 text-sm text-muted">
          {data.status === 'unavailable'
            ? 'Comparisons will appear when an administrator imports the holiday calendar.'
            : 'No holiday window in this selection had enough recorded days and matching weekdays for a comparison.'}
        </p>
      )}
      {data.comparisons.length > 0 && (
        <details className="mt-3 border-t border-line pt-3">
          <summary className="cursor-pointer text-sm font-semibold text-link">
            View each holiday
          </summary>
          <DataTable
            columns={{
              holiday: 'Observed holiday',
              window: 'Holiday average',
              baseline: 'Matched average',
              change: 'Percent difference',
            }}
            viewportClassName="mt-3 max-h-80"
            viewportLabel="Comparison by holiday"
          >
            {data.comparisons.map(({ holiday, comparison }) => (
              <tr key={holiday.date} className="even:bg-canvas/70">
                <th scope="row" className="font-semibold">
                  {holiday.name}
                  <span className="block text-xs font-normal whitespace-nowrap text-muted">
                    {dateLabel(holiday.date)}
                  </span>
                </th>
                <td>{comparison ? format(comparison.observed_daily_average) : '—'}</td>
                <td>{comparison ? format(comparison.baseline_daily_average) : '—'}</td>
                <td>{changeLabel(comparison?.percent_difference)}</td>
              </tr>
            ))}
          </DataTable>
        </details>
      )}
    </Panel>
  )
}

export function CalendarProvenance({
  source,
  onRefresh,
}: {
  source: CalendarSource
  onRefresh: () => void
}) {
  const { account } = useSession()
  const [refreshing, setRefreshing] = useState(false)
  const [failed, setFailed] = useState(false)

  async function refresh() {
    setFailed(false)
    setRefreshing(true)
    try {
      await refreshExternalCalendar()
      onRefresh()
    } catch {
      setFailed(true)
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <Panel aria-labelledby="holiday-source">
      <PanelHeading
        id="holiday-source"
        title="Calendar source and comparison method"
        icon="calendar"
        className="relative"
      >
        Check where the holiday dates came from and how comparable days were selected.
      </PanelHeading>
      <p className="mt-2 text-sm">
        <a
          href={source.source_url}
          className="font-semibold text-link hover:underline"
          target="_blank"
          rel="noreferrer"
        >
          {source.name}
        </a>
        {source.covered_years.length > 0 && (
          <span className="text-muted"> · Coverage {source.covered_years.join(', ')}</span>
        )}
      </p>
      <p className="mt-2 text-sm text-muted">
        Each holiday date is joined to recorded purchase dates. Matches use the nearest recorded day
        that falls on the same weekday 2–4 weeks before and after in the same year, outside every
        holiday window. A comparison requires a match for every day in the selected window.
      </p>
      <p className="mt-2 text-sm text-muted">
        Promotions, seasonality, and store hours may also explain the differences. These comparisons
        show associations with federal holidays.
      </p>
      {source.status !== 'available' && account?.roles.includes('Administrator') && (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <button
            type="button"
            className="rounded-lg bg-brand px-3 py-2 font-semibold text-white hover:bg-link disabled:opacity-60"
            disabled={refreshing}
            onClick={() => void refresh()}
          >
            {refreshing
              ? 'Checking calendar…'
              : source.version
                ? 'Retry calendar refresh'
                : 'Import holiday calendar'}
          </button>
          {failed && (
            <p role="alert" className="text-error">
              The calendar could not be refreshed. Try again.
            </p>
          )}
        </div>
      )}
      <details className="mt-3 border-t border-line pt-3">
        <summary className="cursor-pointer text-sm font-semibold text-link">
          View source details
        </summary>
        <dl className="mt-2 space-y-2 text-sm text-muted">
          <div>
            <dt className="font-semibold text-ink">Archive</dt>
            <dd>
              <a
                href={source.download_url}
                className="font-semibold text-link hover:underline"
                target="_blank"
                rel="noreferrer"
              >
                Download calendar archive ({source.format})
              </a>
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Retrieved</dt>
            <dd>
              {source.retrieved_at
                ? new Date(source.retrieved_at).toISOString()
                : 'Awaiting first successful import'}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">License</dt>
            <dd>{source.license}</dd>
          </div>
          {source.version && (
            <div>
              <dt className="font-semibold text-ink">Archive version</dt>
              <dd className="wrap-anywhere">{source.version}</dd>
            </div>
          )}
        </dl>
      </details>
    </Panel>
  )
}
