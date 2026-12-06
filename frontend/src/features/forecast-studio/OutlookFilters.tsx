import { useState } from 'react'
import type { ForecastOverview, OutlookScope } from '../../api/forecastOutlook'
import { Panel } from '../../components/Panel'
import { dateLabel } from '../../lib/format'
import { horizonLabels } from '../forecast-accuracy/horizons'

const field = 'w-full min-w-0 rounded-lg border border-field-line bg-surface px-3 py-2 text-sm'
const label = 'grid min-w-0 gap-1 text-xs font-medium text-nav'
const linkedCutoff = 'linked-cutoff'
const savedAt = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
})

export function OutlookFilters({
  data,
  scope,
  horizon,
  apply,
}: {
  data: ForecastOverview
  scope: OutlookScope
  horizon: number
  apply: (scope: OutlookScope, horizon: number) => void
}) {
  const [commodity, setCommodity] = useState(scope.commodity ?? data.commodity ?? '')
  const [region, setRegion] = useState(scope.region ?? '')
  const [run, setRun] = useState(scope.run_id ?? (scope.as_of ? linkedCutoff : ''))
  const [lookAhead, setLookAhead] = useState(horizon)
  const scopeMatches = commodity === data.commodity && region === (data.region ?? '')
  const runs = scopeMatches ? data.runs : []

  return (
    <Panel>
      <form
        aria-label="Demand outlook filters"
        className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_0.8fr_0.8fr_1.5fr_auto]"
        onSubmit={(event) => {
          event.preventDefault()
          apply(
            {
              commodity: commodity || undefined,
              region: region || undefined,
              run_id: scopeMatches && run !== linkedCutoff ? run || undefined : undefined,
              as_of: scopeMatches && run === linkedCutoff ? scope.as_of : undefined,
            },
            lookAhead,
          )
        }}
      >
        <label className={label}>
          Commodity
          <select
            className={field}
            value={commodity}
            onChange={(event) => {
              setCommodity(event.target.value)
              setRun('')
            }}
          >
            {!data.commodities.length && <option value="">No commodities</option>}
            {commodity && !data.commodities.includes(commodity) && (
              <option value={commodity}>Commodity unavailable</option>
            )}
            {data.commodities.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Region
          <select
            className={field}
            value={region}
            onChange={(event) => {
              setRegion(event.target.value)
              setRun('')
            }}
          >
            <option value="">All regions</option>
            {region && !data.regions.includes(region) && (
              <option value={region}>Region unavailable</option>
            )}
            {data.regions.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          How far ahead
          <select
            className={field}
            value={lookAhead}
            onChange={(event) => setLookAhead(Number(event.target.value))}
          >
            {horizonLabels.map(({ weeks, label }) => (
              <option key={weeks} value={weeks}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Saved forecast
          <select
            className={field}
            value={run}
            disabled={!runs.length && !run}
            onChange={(event) => setRun(event.target.value)}
          >
            <option value="">
              {!scopeMatches
                ? 'Apply filters to find runs'
                : runs.length
                  ? 'Latest saved cutoff'
                  : 'No saved runs'}
            </option>
            {scope.as_of && <option value={linkedCutoff}>Cutoff {scope.as_of}</option>}
            {run && run !== linkedCutoff && !runs.some(({ id }) => run === id) && (
              <option value={run} disabled>
                Saved forecast unavailable
              </option>
            )}
            {runs.map(({ id, as_of, checked_at, status }) => (
              <option key={id} value={id}>
                {as_of ? dateLabel(as_of) : 'No complete cutoff'} · Saved{' '}
                {savedAt.format(new Date(checked_at))} UTC
                {status === 'insufficient_history'
                  ? ' · Insufficient history'
                  : status === 'failed'
                    ? ' · Failed'
                    : ''}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold whitespace-nowrap text-white hover:bg-link"
        >
          Apply filters
        </button>
      </form>
    </Panel>
  )
}
