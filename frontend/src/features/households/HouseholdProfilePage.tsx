import { useCallback, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  getHousehold,
  getHouseholdSummary,
  getHouseholdTrends,
  type PurchaseFilters,
  type PurchaseScope,
} from '../../api/households'
import { useRequest } from '../../api/useRequest'
import { household360Path, householdProfilePath, householdPurchasePath } from '../../app/workspaces'
import { Panel } from '../../components/Panel'
import { TrendChart } from '../../components/TrendChart'
import { WorkspaceHeader } from '../../components/layout/WorkspaceHeader'
import { dateLabel, moneyLabel, numberLabel } from '../../lib/format'
import { HouseholdChooser } from './HouseholdChooser'
import { scopeSearch, useHouseholdScope } from './householdScope'
import { HouseholdScopeFilters, HouseholdSelector, HouseholdTabs } from './HouseholdShared'

const attributes = {
  age_range: 'Age range (AGE_RANGE)',
  income_range: 'Income range (INCOME_RANGE)',
  marital_status: 'Marital status (MARITAL)',
  household_size: 'Household size (HH_SIZE)',
  household_composition: 'Household composition (HSHD_COMPOSITION)',
  homeowner: 'Homeowner (HOMEOWNER)',
  children: 'Children (CHILDREN)',
  loyalty_flag: 'Loyalty (L)',
} as const

function HistoryLink({
  id,
  scope,
  children,
}: {
  id: string
  scope: PurchaseScope
  children: React.ReactNode
}) {
  return (
    <Link
      className="font-semibold text-link underline"
      to={{ pathname: householdPurchasePath(id), search: scopeSearch(scope) }}
    >
      {children}
    </Link>
  )
}

export function HouseholdProfilePage() {
  const { householdId = '10' } = useParams()
  const [search, setSearch] = useSearchParams()
  const scope = useHouseholdScope(search)
  const navigate = useNavigate()
  const [choosing, setChoosing] = useState(false)
  const loadProfile = useCallback(
    (signal: AbortSignal) => getHousehold(householdId, signal),
    [householdId],
  )
  const loadActivity = useCallback(
    async (signal: AbortSignal) => {
      const [summary, trends] = await Promise.all([
        getHouseholdSummary(householdId, scope, signal),
        getHouseholdTrends(householdId, scope, signal),
      ])
      if (
        JSON.stringify(summary.evidence.source_versions) !==
        JSON.stringify(trends.evidence.source_versions)
      ) {
        throw new Error('Source data changed while loading. Please retry.')
      }
      return { summary, trends }
    },
    [householdId, scope],
  )
  const identity = useRequest(loadProfile)
  const activity = useRequest(loadActivity)
  const profile = identity.result?.data?.profile
  const issue = identity.result?.data?.message
  const data = activity.result?.data
  const summary = data?.summary
  const source = summary?.evidence
  const id = profile?.household_id ?? householdId

  function apply(filters: PurchaseFilters) {
    const next = scopeSearch({
      start: filters.start,
      end: filters.end,
      region: filters.region,
      preset: filters.preset,
      year: filters.year,
    })
    if (next !== scopeSearch(scope)) setSearch(next)
  }

  return (
    <div className="space-y-4">
      <WorkspaceHeader path={household360Path} />
      <HouseholdTabs id={id} scope={scope} active="profile" />
      <HouseholdSelector id={householdId} profile={profile} change={() => setChoosing(true)} />
      {choosing && (
        <HouseholdChooser
          currentId={profile?.household_id}
          scope={scope}
          cancel={() => setChoosing(false)}
          open={(next) => {
            setChoosing(false)
            if (next !== profile?.household_id)
              navigate({ pathname: householdProfilePath(next), search: scopeSearch(scope) })
          }}
        />
      )}
      {(issue || identity.result?.error) && (
        <Panel>
          <p role="alert">{issue ?? 'Could not load the household.'}</p>
          {!issue && (
            <button className="text-link underline" onClick={identity.retry}>
              Retry household
            </button>
          )}
        </Panel>
      )}
      {!issue && !identity.result?.error && (
        <>
          <Panel aria-label="Imported household profile" aria-busy={!profile}>
            <h2 className="text-lg font-semibold">Imported demographics and loyalty</h2>
            <p className="mt-1 text-sm text-muted">
              Values supplied in the household dataset. Missing values are Unknown.
            </p>
            {profile ? (
              <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {Object.entries(attributes).map(([key, title]) => (
                  <div key={key}>
                    <dt className="text-xs text-muted">{title}</dt>
                    <dd className="mt-1 font-semibold">
                      {profile[key as keyof typeof attributes] || 'Unknown'}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p role="status">Loading household profile…</p>
            )}
          </Panel>
          <HouseholdScopeFilters
            key={scopeSearch(scope)}
            applied={scope}
            suggestedYear={profile?.counts.last_purchase_date?.slice(0, 4)}
            apply={apply}
          />
          {activity.result?.error ? (
            <Panel>
              <p role="alert">
                Could not load household activity. Check the filters or retry if the source data
                changed.
              </p>
              <button className="text-link underline" onClick={activity.retry}>
                Retry activity
              </button>
            </Panel>
          ) : !summary ? (
            <Panel>
              <p role="status">Loading observed shopping activity…</p>
            </Panel>
          ) : (
            <>
              <Panel aria-label="Observed shopping summary">
                <h2 className="text-lg font-semibold">Observed shopping summary</h2>
                <p className="mt-1 text-sm text-muted">
                  Recorded activity including refunds and negative adjustments.{' '}
                  {scope.region ?? 'All regions'}.
                </p>
                <dl className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-3">
                  {[
                    ['Net spend', moneyLabel(summary.counts.net_spend)],
                    ['Net units', numberLabel(summary.counts.net_units)],
                    ['Shopping baskets', numberLabel(summary.counts.basket_count)],
                    [
                      'Recency',
                      summary.recency_days == null
                        ? 'Unavailable'
                        : `${numberLabel(summary.recency_days)} days`,
                    ],
                    [
                      'Frequency',
                      summary.baskets_per_week == null
                        ? 'Unavailable'
                        : `${Number(summary.baskets_per_week).toFixed(2)} baskets / week`,
                    ],
                    ['Matching transaction lines', numberLabel(summary.counts.result_count)],
                  ].map(([title, value]) => (
                    <div key={title}>
                      <dt className="text-xs text-muted">{title}</dt>
                      <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-4 text-sm text-muted">
                  First matching record:{' '}
                  {summary.counts.first_purchase_date
                    ? dateLabel(summary.counts.first_purchase_date)
                    : 'Unavailable'}
                  . Last matching record:{' '}
                  {summary.counts.last_purchase_date
                    ? dateLabel(summary.counts.last_purchase_date)
                    : 'Unavailable'}
                  .
                </p>
                {!summary.counts.result_count && (
                  <p className="mt-3 text-sm">
                    No purchase records match these filters. Imported profile attributes remain
                    available.
                  </p>
                )}
                <div className="mt-4">
                  <HistoryLink id={id} scope={scope}>
                    View purchase history
                  </HistoryLink>
                </div>
              </Panel>
              <Panel aria-label="Historical household activity">
                <h2 className="text-lg font-semibold">Monthly shopping trend</h2>
                <p className="text-sm text-muted">
                  Net spend across the selected dates. Partial months and date presets use only
                  selected days.
                </p>
                {!!data?.trends.buckets.length && (
                  <TrendChart
                    label="Monthly household net spend"
                    format={moneyLabel}
                    ticks={data.trends.buckets.map((bucket, index) => ({
                      index,
                      label: dateLabel(bucket.start),
                    }))}
                    series={[
                      {
                        id: 'current',
                        label: 'Net spend',
                        points: data.trends.buckets.map((bucket, index) => ({
                          index,
                          value: Number(bucket.counts.net_spend),
                          label: `${dateLabel(bucket.start)} – ${dateLabel(bucket.end)}`,
                        })),
                      },
                    ]}
                  />
                )}
                {!data?.trends.buckets.length ? (
                  <p className="mt-3 text-sm">No imported date coverage matches these filters.</p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <caption className="sr-only">
                        Monthly activity and links to matching purchase records
                      </caption>
                      <thead>
                        <tr>
                          {['Selected dates', 'Net spend', 'Net units', 'Baskets', 'History'].map(
                            (title) => (
                              <th className="p-2" key={title}>
                                {title}
                              </th>
                            ),
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {data.trends.buckets.map((bucket) => (
                          <tr key={bucket.start} className="border-t border-line">
                            <th className="p-2 font-normal">
                              {dateLabel(bucket.start)} – {dateLabel(bucket.end)}
                            </th>
                            <td className="p-2">{moneyLabel(bucket.counts.net_spend)}</td>
                            <td className="p-2">{numberLabel(bucket.counts.net_units)}</td>
                            <td className="p-2">{numberLabel(bucket.counts.basket_count)}</td>
                            <td className="p-2">
                              <HistoryLink
                                id={id}
                                scope={{ ...scope, start: bucket.start, end: bucket.end }}
                              >
                                View records for {bucket.start.slice(0, 7)}
                              </HistoryLink>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
              {source && (
                <Panel aria-label="Measurement evidence">
                  <h2 className="text-lg font-semibold">Measurement evidence</h2>
                  <p className="mt-2 text-sm">
                    {source.observation_days} selected calendar days. Recency measured through{' '}
                    {source.as_of ? dateLabel(source.as_of) : 'Unavailable'}. Frequency uses{' '}
                    {summary.counts.basket_count} baskets ÷ {source.observation_days} days × 7.
                  </p>
                  <ul className="mt-2 space-y-1 text-sm text-muted">
                    {source.windows.map((window) => (
                      <li key={window.start}>
                        {dateLabel(window.start)} – {dateLabel(window.end)}
                      </li>
                    ))}
                  </ul>
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer font-semibold text-link">
                      Sources and metric definitions
                    </summary>
                    <p className="mt-2">
                      Source tables: {source.source_tables.join(', ')}. Dataset revisions:
                      households {source.source_versions.households}, transactions{' '}
                      {source.source_versions.transactions}, products{' '}
                      {source.source_versions.products}.
                    </p>
                    <p>
                      Imported date bounds:{' '}
                      {source.source_first_date
                        ? dateLabel(source.source_first_date)
                        : 'Unavailable'}{' '}
                      –{' '}
                      {source.source_last_date ? dateLabel(source.source_last_date) : 'Unavailable'}
                      .
                    </p>
                    <ul className="mt-2 space-y-1">
                      {Object.entries(source.definitions).map(([name, definition]) => (
                        <li key={name}>{definition}</li>
                      ))}
                    </ul>
                  </details>
                </Panel>
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}
