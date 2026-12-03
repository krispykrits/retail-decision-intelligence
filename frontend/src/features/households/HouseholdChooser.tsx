import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  getChooserSummary,
  getHouseholdChoices,
  type ChooserCriteria,
  type ChooserFilters,
} from '../../api/households'
import { useRequest } from '../../api/useRequest'
import { DataTable } from '../../components/DataTable'
import { Skeleton } from '../../components/Skeleton'
import { dateLabel, moneyLabel, numberLabel } from '../../lib/format'

export type ChooserScope = Pick<ChooserFilters, 'start' | 'end' | 'region' | 'preset' | 'year'>

const input = 'w-full rounded-lg border border-field-line bg-surface px-2 py-2 text-sm'
const label = 'grid min-w-0 gap-1 text-xs font-medium text-nav'
const primary =
  'rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-link disabled:opacity-50'
const secondary =
  'rounded-lg border border-field-line px-3 py-2 text-sm font-semibold text-link hover:bg-nav-hover disabled:opacity-50'
const defaultActivity = 'with_purchases'
const initial = {
  sort: 'household_id',
  direction: 'asc',
  page: 1,
  page_size: 5,
} as const
type ChooserPaging = Pick<ChooserFilters, 'sort' | 'direction' | 'page' | 'page_size'>

function sameCriteria(current: ChooserCriteria, next: ChooserCriteria) {
  const fields = new Set([...Object.keys(current), ...Object.keys(next)]) as Set<
    keyof ChooserCriteria
  >
  return [...fields].every((field) => current[field] === next[field])
}

const columns = {
  household_id: 'Household ID',
  loyalty_flag: 'Loyalty',
  last_purchase: 'Last purchase',
  basket_count: 'Baskets',
  net_spend: 'Net spend',
}
const demographics = {
  age_range: 'Age range',
  income_range: 'Income range',
  household_size: 'Household size',
} as const
const demographicKeys = Object.keys(demographics) as (keyof typeof demographics)[]

function scopeLabel(scope: ChooserScope) {
  const format = (value: string) => (Number.isNaN(Date.parse(value)) ? value : dateLabel(value))
  const range = scope.preset
    ? `Last 7 days of Aug–Dec ${scope.year}`
    : scope.start && scope.end
      ? `${format(scope.start)} – ${format(scope.end)}`
      : scope.start
        ? `From ${format(scope.start)}`
        : scope.end
          ? `Through ${format(scope.end)}`
          : 'All recorded dates'
  return `${range} · ${scope.region ?? 'All regions'}`
}

export function HouseholdChooser({
  currentId,
  scope,
  cancel,
  open,
}: {
  currentId?: string
  scope: ChooserScope
  cancel: () => void
  open: (id: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [criteria, setCriteria] = useState<ChooserCriteria>({})
  const [activity, setActivity] = useState<NonNullable<ChooserFilters['activity']>>(defaultActivity)
  const [paging, setPaging] = useState<ChooserPaging>(initial)
  const [formVersion, setFormVersion] = useState(0)
  const [picked, setPicked] = useState<string>()
  const [validation, setValidation] = useState('')
  const selected = picked ?? currentId

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  const loadSummary = useCallback(
    (signal: AbortSignal) => getChooserSummary({ ...scope, ...criteria }, signal),
    [scope, criteria],
  )
  const loadRows = useCallback(
    async (signal: AbortSignal) => ({
      ...(await getHouseholdChoices({ ...scope, ...criteria, ...paging, activity }, signal)),
      criteria,
      activity,
      paging,
      scope,
    }),
    [scope, criteria, paging, activity],
  )
  const stats = useRequest(loadSummary)
  const grid = useRequest(loadRows)
  const choices = grid.result?.data?.choices
  const previous = grid.previousData
  const displayed =
    grid.result?.data ??
    (grid.result === undefined &&
    previous?.criteria === criteria &&
    previous.activity === activity &&
    previous.scope === scope
      ? previous
      : undefined)
  const visibleRows = displayed?.choices
  const displayedPaging = displayed?.paging
  const summary = stats.result?.data
  const visibleSummary = summary ?? stats.previousData
  const options = visibleSummary?.options
  const busy = !grid.result
  const page = paging.page ?? initial.page
  const withPurchases = summary?.with_purchases ?? 0
  const withoutPurchases = summary?.without_purchases ?? 0
  const count =
    activity === 'all'
      ? withPurchases + withoutPurchases
      : activity === 'without_purchases'
        ? withoutPurchases
        : withPurchases
  const lastPage = Math.max(1, Math.ceil(count / initial.page_size))

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const read = (key: string) => String(form.get(key) ?? '').trim() || undefined
    const id = read('id')
    if (id && !/^[0-9]{1,32}$/.test(id)) {
      setValidation('Enter a household ID with 1–32 digits.')
      return
    }
    setValidation('')
    const loyalty = read('loyalty')
    const nextActivity = form.get('activity') as typeof activity
    const next: ChooserCriteria = {
      id,
      loyalty: loyalty === 'Y' || loyalty === 'N' ? loyalty : undefined,
      min_spend: read('min_spend'),
      min_baskets: read('min_baskets') ? Number(read('min_baskets')) : undefined,
      purchased_since: read('purchased_since'),
      ...Object.fromEntries(demographicKeys.map((key) => [key, read(key)])),
    }
    const criteriaChanged = !sameCriteria(criteria, next)
    if (!criteriaChanged && activity === nextActivity) return
    if (criteriaChanged) setCriteria(next)
    setActivity(nextActivity)
    if (page !== 1) setPaging((previous) => ({ ...previous, page: 1 }))
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="choose-household"
      onCancel={(event) => {
        event.preventDefault()
        cancel()
      }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-3xl bg-surface text-ink shadow-xl backdrop:bg-ink/45"
    >
      <div className="flex h-full flex-col">
        <header className="flex items-start justify-between gap-4 border-b border-line px-4 py-4 sm:px-6">
          <div>
            <h2 id="choose-household" className="text-2xl font-semibold tracking-tight">
              Choose a household
            </h2>
            <p className="text-sm text-muted">Browse households or narrow the list with filters.</p>
          </div>
          <button
            type="button"
            aria-label="Close household chooser"
            onClick={cancel}
            className={secondary}
          >
            ×
          </button>
        </header>
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div aria-live="polite">
              {visibleSummary && (
                <>
                  <p className="font-semibold">
                    {numberLabel(visibleSummary.with_purchases)} households with purchases
                  </p>
                  <p className="text-sm text-muted">
                    {numberLabel(visibleSummary.with_purchases + visibleSummary.without_purchases)}{' '}
                    households available
                  </p>
                </>
              )}
            </div>
            <p className="rounded-full bg-canvas px-3 py-1.5 text-xs text-muted">
              {scopeLabel(scope)}
            </p>
          </div>
          <form
            key={formVersion}
            onSubmit={apply}
            className="grid grid-cols-2 gap-3 sm:grid-cols-3"
          >
            <label className={`${label} col-span-full`}>
              Household ID (optional)
              <input
                className={input}
                name="id"
                inputMode="numeric"
                maxLength={32}
                defaultValue={criteria.id ?? ''}
              />
            </label>
            <label className={label}>
              Activity
              <select className={input} name="activity" key={activity} defaultValue={activity}>
                <option value="with_purchases">With purchases</option>
                <option value="without_purchases">Without purchases</option>
                <option value="all">All households</option>
              </select>
            </label>
            <label className={label}>
              Loyalty
              <select className={input} name="loyalty">
                <option value="">All</option>
                <option value="Y">Yes</option>
                <option value="N">No</option>
              </select>
            </label>
            <label className={label}>
              Minimum net spend
              <input
                className={input}
                name="min_spend"
                type="number"
                step="0.01"
                placeholder="Any amount"
              />
            </label>
            <label className={label}>
              Minimum basket count
              <input
                className={input}
                name="min_baskets"
                type="number"
                min={0}
                max={2147483647}
                placeholder="Any"
              />
            </label>
            <label className={label}>
              Last purchase on or after
              <input className={input} name="purchased_since" type="date" />
            </label>
            <details className="col-span-full rounded-lg border border-line px-3 py-2">
              <summary className="cursor-pointer text-sm font-semibold text-link">
                Demographics
              </summary>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {demographicKeys.map((field) => (
                  <label className={label} key={field}>
                    {demographics[field]}
                    <select className={input} name={field}>
                      <option value="">All</option>
                      {options?.[field].map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </details>
            {validation && (
              <p role="alert" className="col-span-full text-sm text-error">
                {validation}
              </p>
            )}
            <div className="col-span-full flex items-center gap-3">
              <button type="submit" className={primary}>
                Apply filters
              </button>
              <button
                type="button"
                className={secondary}
                onClick={() => {
                  if (!sameCriteria(criteria, {})) setCriteria({})
                  setActivity(defaultActivity)
                  if (
                    paging.sort !== initial.sort ||
                    paging.direction !== initial.direction ||
                    page !== 1
                  ) {
                    setPaging(initial)
                  }
                  setFormVersion((value) => value + 1)
                  setValidation('')
                }}
              >
                Clear
              </button>
            </div>
          </form>
          {(grid.result?.error || stats.result?.error || grid.result?.data?.message) && (
            <p role="alert" className="text-sm text-error">
              {grid.result?.data?.message ?? 'Could not load households.'}
              {!grid.result?.data?.message && (
                <button
                  type="button"
                  className="ml-2 font-semibold text-link"
                  onClick={() => {
                    if (grid.result?.error) grid.retry()
                    if (stats.result?.error) stats.retry()
                  }}
                >
                  Retry
                </button>
              )}
            </p>
          )}
          <DataTable
            columns={Object.fromEntries(
              Object.entries(columns).map(([key, title]) => [
                key,
                <button
                  type="button"
                  className="whitespace-nowrap hover:text-link"
                  disabled={busy}
                  onClick={() => {
                    setPaging((previous) => ({
                      ...previous,
                      sort: key as ChooserFilters['sort'],
                      direction:
                        previous.sort === key && previous.direction !== 'desc' ? 'desc' : 'asc',
                      page: 1,
                    }))
                  }}
                >
                  {title}{' '}
                  {displayedPaging?.sort === key && (
                    <span aria-hidden="true">
                      {displayedPaging.direction === 'desc' ? '↓' : '↑'}
                    </span>
                  )}
                </button>,
              ]),
            )}
            sort={
              displayedPaging?.sort
                ? {
                    column: displayedPaging.sort,
                    direction: displayedPaging.direction === 'desc' ? 'descending' : 'ascending',
                  }
                : undefined
            }
            busy={busy}
            viewportLabel="Household results"
            viewportClassName="min-h-62"
            className="whitespace-nowrap"
          >
            {busy &&
              !visibleRows &&
              Array.from({ length: initial.page_size }, (_, index) => (
                <tr key={index} aria-hidden="true">
                  {Object.keys(columns).map((key) => (
                    <td key={key}>
                      <Skeleton className="h-4 w-12" />
                    </td>
                  ))}
                </tr>
              ))}
            {visibleRows?.rows.map((row) => (
              <tr
                key={row.household_id}
                className={selected === row.household_id ? 'bg-nav-selected' : 'even:bg-canvas/60'}
              >
                <td>
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="radio"
                      name="household-choice"
                      checked={selected === row.household_id}
                      onChange={() => setPicked(row.household_id)}
                    />
                    <span className="font-semibold tabular-nums">{row.household_id}</span>
                    {currentId === row.household_id && (
                      <span className="text-xs text-muted">Current</span>
                    )}
                  </label>
                </td>
                <td>
                  {row.loyalty_flag === 'Y' ? 'Yes' : row.loyalty_flag === 'N' ? 'No' : 'Unknown'}
                </td>
                <td>{row.last_purchase ? dateLabel(row.last_purchase) : 'No purchase recorded'}</td>
                <td>{numberLabel(row.basket_count)}</td>
                <td>{moneyLabel(row.net_spend)}</td>
              </tr>
            ))}
            {choices && choices.rows.length === 0 && (
              <tr>
                <td colSpan={5}>No households match these filters.</td>
              </tr>
            )}
          </DataTable>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p role="status" className="text-muted">
              {busy
                ? 'Loading households…'
                : choices &&
                  summary &&
                  (choices.rows.length
                    ? `${numberLabel((page - 1) * initial.page_size + 1)}–${numberLabel((page - 1) * initial.page_size + choices.rows.length)} of ${numberLabel(count)}`
                    : '0 households')}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={secondary}
                disabled={busy || page <= 1}
                onClick={() => setPaging({ ...paging, page: page - 1 })}
              >
                Previous
              </button>
              <span aria-label="Current household results page">{page}</span>
              <button
                type="button"
                className={secondary}
                disabled={busy || page >= lastPage}
                onClick={() => setPaging({ ...paging, page: page + 1 })}
              >
                Next
              </button>
            </div>
          </div>
          {activity === 'with_purchases' && summary && summary.without_purchases > 0 && (
            <button
              type="button"
              className="text-sm font-semibold text-link underline"
              onClick={() => {
                setActivity('all')
                setPaging({ ...paging, page: 1 })
              }}
            >
              Include households without purchases ({numberLabel(summary.without_purchases)})
            </button>
          )}
          <p className="border-t border-line pt-3 text-xs text-muted">
            Your date and region filters stay applied when you open a household.
          </p>
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-4 sm:px-6">
          <p className="font-semibold">
            {selected ? `Selected: ${selected}` : 'Select a household'}
          </p>
          <div className="flex gap-2">
            <button type="button" className={secondary} onClick={cancel}>
              Cancel
            </button>
            <button
              type="button"
              className={primary}
              disabled={!selected}
              onClick={() => selected && open(selected)}
            >
              Open household
            </button>
          </div>
        </footer>
      </div>
    </dialog>
  )
}
