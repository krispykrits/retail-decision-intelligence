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
import { WorkspaceHeader } from '../../components/layout/WorkspaceHeader'
import { HouseholdChooser } from './HouseholdChooser'
import { scopeSearch, useHouseholdScope } from './householdScope'
import { HouseholdScopeFilters, HouseholdSelector, HouseholdTabs } from './HouseholdShared'
import {
  ProfileDetails,
  ShoppingMetrics,
  ShoppingSummary,
  ShoppingTrend,
} from './HouseholdProfilePanels'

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
      className="text-sm font-semibold text-link hover:underline"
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
        <Panel className="flex flex-wrap items-center gap-3 text-sm">
          <p role="alert" className="text-error">
            {issue ?? 'Could not load the household.'}
          </p>
          {!issue && (
            <button
              type="button"
              className="font-semibold text-link hover:underline"
              onClick={identity.retry}
            >
              Retry household
            </button>
          )}
        </Panel>
      )}
      {!issue && !identity.result?.error && (
        <>
          <HouseholdScopeFilters
            key={scopeSearch(scope)}
            applied={scope}
            suggestedYear={profile?.counts.last_purchase_date?.slice(0, 4)}
            apply={apply}
          />
          {activity.result?.error ? (
            <Panel className="flex flex-wrap items-center gap-3 text-sm">
              <p role="alert" className="text-error">
                Could not load household activity. Check the filters or retry if the source data
                changed.
              </p>
              <button
                type="button"
                className="font-semibold text-link hover:underline"
                onClick={activity.retry}
              >
                Retry activity
              </button>
            </Panel>
          ) : (
            <ShoppingMetrics summary={summary} busy={!activity.result} />
          )}
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <ProfileDetails profile={profile} />
            {!activity.result?.error && (
              <ShoppingTrend
                buckets={data?.trends.buckets}
                historyLink={(month) => (
                  <HistoryLink id={id} scope={{ ...scope, start: month.start, end: month.end }}>
                    View records for {month.start.slice(0, 7)}
                  </HistoryLink>
                )}
              />
            )}
          </div>
          {summary && (
            <ShoppingSummary summary={summary}>
              <HistoryLink id={id} scope={scope}>
                View purchase history <span aria-hidden="true">→</span>
              </HistoryLink>
            </ShoppingSummary>
          )}
        </>
      )}
    </div>
  )
}
