import { useCallback, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  getExternalCommodities,
  getExternalImpact,
  type ExternalQuery,
} from '../../api/externalFactors'
import { useRequest } from '../../api/useRequest'
import { customerIntelligencePath, forecastStudioPath } from '../../app/workspaces'
import { Panel } from '../../components/Panel'
import { Skeleton } from '../../components/Skeleton'
import { WorkspaceHeader } from '../../components/layout/WorkspaceHeader'
import { CustomerTabs } from '../customer-value/CustomerTabs'
import { regions } from '../customer-value/cohortQuery'
import { HolidayFilters } from './HolidayFilters'
import { CalendarProvenance, HolidayComparisons, HolidaySummary } from './HolidayPanels'
import { HolidayTrend } from './HolidayTrend'

const charts = 'grid items-start gap-4 lg:grid-cols-2'

function readQuery(search: URLSearchParams): ExternalQuery {
  const window = search.get('window')
  return {
    from_date: search.get('from_date') || undefined,
    to_date: search.get('to_date') || undefined,
    commodity: search.get('commodity') || undefined,
    region: regions.find((value) => value === search.get('region')),
    metric: search.get('metric') === 'spend' ? 'spend' : undefined,
    window: window === '0' || window === '1' || window === '2' ? Number(window) : undefined,
  }
}

function ResultsSkeleton() {
  return (
    <div role="status" aria-label="Loading holiday analysis" className="space-y-4">
      <Panel>
        <Skeleton className="h-24 w-full" />
      </Panel>
      <div className={charts}>
        <Panel>
          <Skeleton className="h-60 w-full" />
        </Panel>
        <Panel>
          <Skeleton className="h-60 w-full" />
        </Panel>
      </div>
    </div>
  )
}

export function ExternalFactorsPage() {
  const [search, setSearch] = useSearchParams()
  const query = useMemo(() => readQuery(search), [search])
  const load = useCallback((signal: AbortSignal) => getExternalImpact(query, signal), [query])
  const analysis = useRequest(load)
  const commodities = useRequest(getExternalCommodities)
  const data = analysis.result?.data

  function apply(next: ExternalQuery) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(next)) {
      if (value !== undefined && !(key === 'window' && value === 3)) params.set(key, String(value))
    }
    if (params.toString() !== search.toString()) setSearch(params)
  }

  const outlookQuery = new URLSearchParams()
  if (query.commodity) outlookQuery.set('commodity', query.commodity)
  if (query.region) outlookQuery.set('region', query.region)
  const metric = query.metric ?? 'units'

  return (
    <div className="space-y-4">
      <WorkspaceHeader path={customerIntelligencePath} />
      <CustomerTabs />
      <HolidayFilters
        key={search.toString()}
        query={query}
        commodities={commodities.result?.data}
        apply={apply}
      />
      {commodities.result?.error && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p role="alert" className="text-error">
            Commodity choices couldn’t be loaded.
          </p>
          <button
            type="button"
            className="font-semibold text-link hover:underline"
            onClick={commodities.retry}
          >
            Retry commodities
          </button>
        </div>
      )}
      {analysis.result?.error ? (
        <Panel className="flex flex-wrap items-center gap-3 text-sm">
          <p role="alert" className="text-error">
            Holiday analysis couldn’t be loaded. Check the dates and filters or retry.
          </p>
          <button
            type="button"
            className="font-semibold text-link hover:underline"
            onClick={analysis.retry}
          >
            Retry analysis
          </button>
        </Panel>
      ) : data ? (
        <>
          <HolidaySummary data={data} />
          <div className={charts}>
            <HolidayTrend
              key={search.toString()}
              data={data}
              metric={metric}
              window={query.window ?? 3}
            />
            <HolidayComparisons data={data} metric={metric} />
          </div>
          <CalendarProvenance source={data.source} onRefresh={analysis.retry} />
          <Link
            to={{ pathname: forecastStudioPath, search: outlookQuery.toString() }}
            className="inline-block text-sm font-semibold text-link hover:underline"
          >
            Explore demand forecasts <span aria-hidden="true">→</span>
          </Link>
        </>
      ) : (
        <ResultsSkeleton />
      )}
    </div>
  )
}
