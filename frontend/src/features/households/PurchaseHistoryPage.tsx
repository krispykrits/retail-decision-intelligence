import { useCallback, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  getHousehold,
  getPurchaseRows,
  getPurchaseSummary,
  type HouseholdProfile,
  type PurchaseFilters,
  type PurchaseRows,
  type PurchaseScope,
  type PurchaseSummary,
} from '../../api/households'
import { useRequest } from '../../api/useRequest'
import { household360Path, householdPurchasePath } from '../../app/workspaces'
import { DataTable } from '../../components/DataTable'
import { Panel, PanelHeading } from '../../components/Panel'
import { Skeleton } from '../../components/Skeleton'
import { WorkspaceHeader } from '../../components/layout/WorkspaceHeader'
import { dateLabel, moneyLabel, numberLabel } from '../../lib/format'
import { HouseholdChooser } from './HouseholdChooser'

const defaultHousehold = '10'
const presetName = 'aug_dec_last_seven_days'
const regions = ['EAST', 'CENTRAL', 'WEST', 'SOUTH'] as const
const pageSizes = [10, 25, 50, 100]
const control = 'w-full min-w-0 rounded-lg border border-field-line bg-surface px-3 py-2 text-sm'
const label = 'grid min-w-0 gap-1 text-xs font-medium text-nav'
const primary = 'rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-link'
const secondary =
  'rounded-lg border border-field-line px-3 py-2 text-sm font-semibold text-link hover:bg-nav-hover disabled:opacity-50'
const columns = {
  household_id: 'Household ID',
  basket_id: 'Basket ID',
  purchase_date: 'Date',
  product_id: 'Product ID',
  department: 'Department',
  commodity: 'Commodity',
  units: 'Units',
  spend: 'Net spend',
}

function HouseholdSelector({
  id,
  profile,
  change,
}: {
  id: string
  profile?: HouseholdProfile
  change: () => void
}) {
  return (
    <Panel aria-labelledby="household-selection">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <PanelHeading
            id="household-selection"
            title={`Household ${profile?.household_id ?? id}`}
            icon="/households"
            className="relative"
          >
            Browse recorded household IDs and purchase activity.
          </PanelHeading>
          {profile && (
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
              <span className="rounded-full bg-canvas px-2 py-0.5 font-semibold">
                Loyalty{' '}
                {profile.loyalty_flag === 'Y'
                  ? '· Yes'
                  : profile.loyalty_flag === 'N'
                    ? '· No'
                    : '· Unknown'}
              </span>
              <span>
                {profile.counts.first_purchase_date
                  ? `First recorded purchase ${dateLabel(profile.counts.first_purchase_date)}`
                  : 'No recorded purchases'}
              </span>
            </p>
          )}
        </div>
        <button type="button" className={secondary} onClick={change}>
          Change household
        </button>
      </div>
    </Panel>
  )
}

function HistoryFilters({
  applied,
  suggestedYear,
  apply,
}: {
  applied: PurchaseFilters
  suggestedYear?: string
  apply: (filters: PurchaseFilters) => void
}) {
  const [mode, setMode] = useState(
    applied.preset ? 'preset' : applied.start || applied.end ? 'custom' : 'all',
  )
  const [error, setError] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const start = String(form.get('start') ?? '') || undefined
    const end = String(form.get('end') ?? '') || undefined
    if (start && end && start > end) {
      setError('Start date must be on or before the end date.')
      return
    }
    setError('')
    apply({
      region: regions.find((region) => region === form.get('region')),
      start,
      end,
      preset: mode === 'preset' ? presetName : undefined,
      year: mode === 'preset' ? Number(form.get('year')) : undefined,
      page_size: applied.page_size,
    })
  }

  return (
    <Panel>
      <form
        aria-label="Purchase history filters"
        onSubmit={submit}
        className="flex flex-wrap items-end gap-3"
      >
        <label className={label}>
          Region
          <select name="region" className={control} defaultValue={applied.region ?? ''}>
            <option value="">All regions</option>
            {regions.map((region) => (
              <option key={region}>{region}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Date selection
          <select
            className={control}
            value={mode}
            onChange={(event) => {
              setMode(event.target.value)
              setError('')
            }}
          >
            <option value="all">All recorded dates</option>
            <option value="custom">Custom date range</option>
            <option value="preset">Last 7 days of Aug–Dec</option>
          </select>
        </label>
        {mode === 'custom' && (
          <>
            <label className={label}>
              Start date
              <input
                type="date"
                className={control}
                name="start"
                defaultValue={applied.start ?? ''}
              />
            </label>
            <label className={label}>
              End date
              <input type="date" className={control} name="end" defaultValue={applied.end ?? ''} />
            </label>
          </>
        )}
        {mode === 'preset' && (
          <label className={label}>
            Preset year
            <input
              type="number"
              className={control}
              name="year"
              required
              min={1}
              max={9999}
              defaultValue={applied.year ?? suggestedYear}
            />
          </label>
        )}
        <button type="submit" className={primary}>
          Apply filters
        </button>
        <button
          type="button"
          className={secondary}
          onClick={(event) => {
            event.currentTarget.form?.reset()
            setMode('all')
            setError('')
            apply({ page_size: applied.page_size })
          }}
        >
          Clear
        </button>
        {mode === 'preset' && (
          <p className="basis-full text-xs text-muted">
            Includes the final seven calendar days of each month from August through December.
          </p>
        )}
        {error && (
          <p className="basis-full text-sm text-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Panel>
  )
}

function HistorySummary({ data }: { data?: PurchaseSummary }) {
  const counts = data?.counts
  const values = counts
    ? [
        numberLabel(counts.result_count),
        numberLabel(counts.basket_count),
        moneyLabel(counts.net_spend),
        numberLabel(counts.net_units),
      ]
    : []
  return (
    <Panel aria-label="Purchase history totals" aria-busy={!counts} className="bg-nav-selected/40">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {['Purchase lines', 'Shopping baskets', 'Net spend', 'Net units'].map((title, index) => (
          <div key={title}>
            <dt className="text-xs text-muted">{title}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {counts ? values[index] : <Skeleton className="h-6 w-20" />}
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  )
}

function PurchaseRecords({
  data,
  summary,
  busy,
  error,
  retry,
  page,
  pageSize,
  update,
}: {
  data?: PurchaseRows
  summary?: PurchaseSummary
  busy: boolean
  error?: true
  retry: () => void
  page: number
  pageSize: number
  update: (page: number, size: number) => void
}) {
  const total = summary?.counts.result_count ?? 0
  const first = ((data?.filters.page ?? page) - 1) * (data?.filters.page_size ?? pageSize) + 1
  const last = Math.max(1, Math.ceil(total / pageSize))
  return (
    <Panel aria-labelledby="purchase-records">
      <PanelHeading
        id="purchase-records"
        title="Purchase records"
        icon="/baskets"
        className="relative"
      >
        Joined household, transaction, and product records. Repeated lines and signed adjustments
        are retained. Totals cover all matching lines across pages.
      </PanelHeading>
      <p className="my-3 text-sm text-muted">
        Order: Household → Basket → Date → Product → Department → Commodity
      </p>
      <DataTable
        columns={columns}
        className="whitespace-nowrap"
        viewportLabel="Purchase record rows"
        busy={busy}
        viewportClassName={
          total
            ? `${pageSize > 10 ? 'h-[32rem]' : 'h-[26rem]'} [scrollbar-gutter:stable]`
            : undefined
        }
      >
        {data
          ? data.rows.map((row) => (
              <tr key={row.line_id} className="even:bg-canvas/70">
                <td className="tabular-nums">{row.household_id}</td>
                <td className="tabular-nums">{row.basket_id}</td>
                <td>{dateLabel(row.purchase_date)}</td>
                <td className="tabular-nums">{row.product_id}</td>
                <td>{row.department}</td>
                <td>{row.commodity}</td>
                <td className="tabular-nums">{numberLabel(row.units)}</td>
                <td className="tabular-nums">{moneyLabel(row.spend)}</td>
              </tr>
            ))
          : Array.from({ length: 5 }, (_, index) => (
              <tr key={index} aria-hidden="true">
                {Object.keys(columns).map((key) => (
                  <td key={key}>
                    <Skeleton className="h-4 w-16" />
                  </td>
                ))}
              </tr>
            ))}
        {!busy && !error && data && data.rows.length === 0 && (
          <tr>
            <td colSpan={Object.keys(columns).length} className="text-muted">
              {total
                ? 'This page has no records. Go to the first page to continue.'
                : 'No purchase records match these filters.'}
            </td>
          </tr>
        )}
      </DataTable>
      {error && (
        <p role="alert" className="mt-2 text-sm text-error">
          Could not load purchase records.{' '}
          <button type="button" className="font-semibold text-link" onClick={retry}>
            Retry
          </button>
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <p role="status" className="text-muted">
          {busy
            ? 'Loading purchase records…'
            : data?.rows.length
              ? `Showing ${numberLabel(first)}–${numberLabel(first + data.rows.length - 1)} of ${numberLabel(total)} purchase lines`
              : `${numberLabel(total)} matching purchase lines`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-muted">
            <span className="sr-only">Rows per page</span>
            <select
              className={control}
              value={pageSize}
              onChange={(event) => update(1, Number(event.target.value))}
            >
              {pageSizes.map((size) => (
                <option key={size} value={size}>
                  {size} rows per page
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={secondary}
            onClick={() => update(page > last ? 1 : page - 1, pageSize)}
            disabled={busy || page === 1}
          >
            {data && page > last ? 'First page' : 'Previous'}
          </button>
          <span className="tabular-nums" aria-label="Current page">
            {page}
          </span>
          <button
            type="button"
            className={secondary}
            onClick={() => update(page + 1, pageSize)}
            disabled={busy || page >= last}
          >
            Next
          </button>
        </div>
      </div>
    </Panel>
  )
}

export function PurchaseHistoryPage() {
  const { householdId = defaultHousehold } = useParams()
  const [search, setSearch] = useSearchParams()
  const navigate = useNavigate()
  const [chooserOpen, setChooserOpen] = useState(false)
  const start = search.get('start') || undefined
  const end = search.get('end') || undefined
  const region = regions.find((entry) => entry === search.get('region'))
  const yearEntry = Number(search.get('year'))
  const year =
    search.get('preset') === presetName &&
    Number.isInteger(yearEntry) &&
    yearEntry >= 1 &&
    yearEntry <= 9999
      ? yearEntry
      : undefined
  const preset = year ? presetName : undefined
  const scope = useMemo<PurchaseScope>(
    () => ({ start, end, region, preset, year }),
    [start, end, region, preset, year],
  )
  const pageEntry = Number(search.get('page'))
  const page =
    Number.isSafeInteger(pageEntry) && pageEntry >= 1 && pageEntry <= 10000000 ? pageEntry : 1
  const pageSize =
    pageSizes.find((size) => size === Number(search.get('page_size'))) ?? pageSizes[0]
  const loadProfile = useCallback(
    (signal: AbortSignal) => getHousehold(householdId, signal),
    [householdId],
  )
  const loadSummary = useCallback(
    (signal: AbortSignal) => getPurchaseSummary(householdId, scope, signal),
    [householdId, scope],
  )
  const loadRows = useCallback(
    (signal: AbortSignal) =>
      getPurchaseRows(householdId, { ...scope, page, page_size: pageSize }, signal),
    [householdId, scope, page, pageSize],
  )
  const profileRequest = useRequest(loadProfile)
  const summaryRequest = useRequest(loadSummary)
  const rowsRequest = useRequest(loadRows)
  const profile = profileRequest.result?.data?.profile
  const issue = profileRequest.result?.data?.message
  const summary = summaryRequest.result?.data
  const previousRows = rowsRequest.previousData
  const rows =
    rowsRequest.result?.data ??
    (previousRows?.household_id === profile?.household_id &&
    Object.entries(scope).every(
      ([key, value]) => (previousRows?.filters[key as keyof PurchaseScope] ?? undefined) === value,
    )
      ? previousRows
      : undefined)
  const filterKey = JSON.stringify([householdId, start, end, region, preset, year])
  const selectedFilters: PurchaseFilters = { start, end, region, preset, year, page_size: pageSize }

  function apply(filters: PurchaseFilters) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(filters)) {
      if (value != null) params.set(key, String(value))
    }
    if (params.toString() === search.toString()) rowsRequest.retry()
    else setSearch(params)
  }

  return (
    <div className="space-y-4">
      <WorkspaceHeader path={household360Path} />
      <div className="overflow-x-auto border-b border-line">
        <span className="inline-block border-b-2 border-brand px-3 py-2 text-sm font-semibold text-link">
          Purchase History
        </span>
      </div>
      <HouseholdSelector id={householdId} profile={profile} change={() => setChooserOpen(true)} />
      {chooserOpen && (
        <HouseholdChooser
          currentId={profile?.household_id}
          scope={scope}
          cancel={() => setChooserOpen(false)}
          open={(id) => {
            setChooserOpen(false)
            if (id === profile?.household_id) return
            const params = new URLSearchParams(search)
            params.delete('page')
            navigate({ pathname: householdPurchasePath(id), search: params.toString() })
          }}
        />
      )}
      {(issue || profileRequest.result?.error || summaryRequest.result?.error) && (
        <Panel className="flex flex-wrap items-center gap-3 text-sm">
          <p role="alert" className="text-error">
            {issue ??
              (profileRequest.result?.error
                ? 'Could not load the household.'
                : 'Could not load purchase totals.')}
          </p>
          {!issue && (
            <button
              type="button"
              className={secondary}
              onClick={() => {
                if (profileRequest.result?.error) profileRequest.retry()
                if (summaryRequest.result?.error) summaryRequest.retry()
              }}
            >
              Retry
            </button>
          )}
        </Panel>
      )}
      {!issue && !profileRequest.result?.error && (
        <>
          {!summaryRequest.result?.error && <HistorySummary data={summary} />}
          <HistoryFilters
            key={filterKey}
            applied={selectedFilters}
            suggestedYear={profile?.counts.last_purchase_date?.slice(0, 4)}
            apply={apply}
          />
          <PurchaseRecords
            data={rows}
            summary={summary}
            busy={!rowsRequest.result}
            error={rowsRequest.result?.error}
            retry={rowsRequest.retry}
            page={page}
            pageSize={pageSize}
            update={(next, size) => apply({ ...selectedFilters, page: next, page_size: size })}
          />
          {summary && (
            <p className="rounded-lg bg-nav-selected px-3 py-2 text-sm text-nav">
              Observed data · Households, Transactions, and Products
              {summary.counts.first_purchase_date &&
                summary.counts.last_purchase_date &&
                ` · ${dateLabel(summary.counts.first_purchase_date)} – ${dateLabel(summary.counts.last_purchase_date)}`}
            </p>
          )}
        </>
      )}
    </div>
  )
}
