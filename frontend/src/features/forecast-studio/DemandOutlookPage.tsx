import { useCallback, useMemo } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import {
  getCommodityDemand,
  getForecastOverview,
  getForecastRun,
  getForecastSeries,
  type OutlookScope,
} from '../../api/forecastOutlook'
import { useRequest } from '../../api/useRequest'
import { forecastAccuracyPath } from '../../app/workspaces'
import { Panel } from '../../components/Panel'
import { Skeleton } from '../../components/Skeleton'
import { Icon } from '../../components/WorkspaceIcon'
import { dateLabel } from '../../lib/format'
import { CommodityQueue } from './CommodityQueue'
import { ForecastHeader } from './ForecastHeader'
import { OutlookChart } from './OutlookChart'
import { OutlookEvidence, PlanningContext } from './OutlookEvidence'
import { OutlookFilters } from './OutlookFilters'

export function DemandOutlookPage() {
  const [search] = useSearchParams()
  if (search.has('check_id')) {
    return <Navigate to={{ pathname: forecastAccuracyPath, search: search.toString() }} replace />
  }
  return <Outlook />
}

function Outlook() {
  const [search, setSearch] = useSearchParams()
  const requestedCommodity = search.get('commodity') || undefined
  const region = search.get('region') || undefined
  const runId = search.get('run_id') || undefined
  const asOf = search.get('as_of') || undefined
  const requestedHorizon = Number(search.get('horizon'))
  const horizon = [1, 2, 3, 4].includes(requestedHorizon) ? requestedHorizon : 4

  const loadOverview = useCallback(
    (signal: AbortSignal) => getForecastOverview({ commodity: requestedCommodity, region }, signal),
    [requestedCommodity, region],
  )
  const overview = useRequest(loadOverview)
  const commodity = requestedCommodity ?? overview.result?.data?.commodity ?? undefined
  const loadSeries = useMemo(
    () =>
      commodity
        ? (signal: AbortSignal) =>
            getForecastSeries({ commodity, region, run_id: runId, as_of: asOf }, signal)
        : undefined,
    [commodity, region, runId, asOf],
  )
  const series = useRequest(loadSeries)
  const data = series.result?.data
  const saved = data?.run
  const completedRun = saved?.status === 'completed' ? saved.id : undefined
  const loadRun = useMemo(
    () =>
      completedRun ? (signal: AbortSignal) => getForecastRun(completedRun, signal) : undefined,
    [completedRun],
  )
  const details = useRequest(loadRun)
  const run = details.result?.data
  const selection =
    run === null ? undefined : data?.forecast.find((point) => point.horizon === horizon)

  const loadQueue = useCallback(
    (signal: AbortSignal) => getCommodityDemand(region, signal),
    [region],
  )
  const queue = useRequest(loadQueue)
  const filterData = overview.result?.data ?? overview.previousData

  function apply(next: OutlookScope, weeks: number) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(next)) if (value) params.set(key, value)
    if (weeks !== 4) params.set('horizon', String(weeks))
    if (search.toString() !== params.toString()) setSearch(params)
  }

  const external = new URLSearchParams()
  if (commodity) external.set('commodity', commodity)
  if (region) external.set('region', region)
  const accuracy = new URLSearchParams(external)
  accuracy.set('horizon', String(horizon))
  if (run !== null && saved?.status === 'completed') accuracy.set('check_id', saved.id)

  const failed = overview.result?.error || series.result?.error
  const reason =
    run === null
      ? 'This forecast is no longer available for the current purchase data.'
      : data?.reason
  const status =
    selection && saved?.as_of
      ? `Forecast available · Cutoff ${dateLabel(saved.as_of)}${selection.model === 'seasonal_naive' ? ' · Seasonal baseline selected' : ''}`
      : `Forecast unavailable · ${reason ?? 'Import purchase data to start.'}`

  return (
    <div className="space-y-4">
      <ForecastHeader />
      {filterData && (
        <OutlookFilters
          key={`${commodity}/${region}/${runId ?? asOf}/${horizon}`}
          data={filterData}
          scope={{
            commodity,
            region,
            run_id: runId,
            as_of: asOf,
          }}
          horizon={horizon}
          apply={apply}
        />
      )}
      {failed ? (
        <Panel className="flex flex-wrap items-center gap-3 text-sm">
          <p role="alert" className="text-error">
            Demand outlook couldn’t be loaded.
          </p>
          <button
            type="button"
            className="font-semibold text-link hover:underline"
            onClick={() => {
              if (overview.result?.error) overview.retry()
              if (series.result?.error) series.retry()
            }}
          >
            Retry outlook
          </button>
          {search.size > 0 && (
            <button
              type="button"
              className="font-semibold text-link hover:underline"
              onClick={() => setSearch({})}
            >
              Reset filters
            </button>
          )}
        </Panel>
      ) : (
        <>
          {(data || (overview.result?.data && !commodity)) && (
            <p
              role="status"
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${selection ? 'bg-nav-selected text-nav' : 'bg-amber-50 text-amber-950'}`}
            >
              <Icon name={selection ? '/forecast' : 'calendar'} className="size-4" />
              {status}
            </p>
          )}
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2.45fr)]">
            <CommodityQueue
              key={region ?? 'all'}
              data={queue.result?.data}
              failed={queue.result?.error}
              retry={queue.retry}
              commodity={commodity}
              choose={(next) => {
                if (next !== commodity) apply({ commodity: next, region }, horizon)
              }}
            />
            <div className="min-w-0 space-y-4">
              {data ? (
                <>
                  <OutlookChart series={data} run={run} horizon={horizon} />
                  <div className="grid items-start gap-4 lg:grid-cols-2">
                    <OutlookEvidence
                      point={selection}
                      run={run}
                      horizon={horizon}
                      search={accuracy.toString()}
                      detailError={details.result?.error}
                      retry={details.retry}
                    />
                    <PlanningContext
                      run={run}
                      horizon={horizon}
                      externalSearch={external.toString()}
                    />
                  </div>
                </>
              ) : (
                <Panel>
                  {overview.result?.data && !commodity ? (
                    <p className="text-sm text-muted">
                      Import products and transactions to view weekly demand.
                    </p>
                  ) : (
                    <div role="status" aria-label="Loading demand outlook">
                      <Skeleton className="h-64 w-full" />
                    </div>
                  )}
                </Panel>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
