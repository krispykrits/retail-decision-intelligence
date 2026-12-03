import { useCallback, useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  getHousehold,
  getPurchaseHistory,
  type HouseholdProfile,
  type PurchaseFilters,
  type PurchaseHistory,
} from '../../api/households'
import { useRequest } from '../../api/useRequest'
import { household360Path, householdPurchasePath } from '../../app/workspaces'
import { DataTable } from '../../components/DataTable'
import { Panel, PanelHeading } from '../../components/Panel'
import { Skeleton } from '../../components/Skeleton'
import { WorkspaceHeader } from '../../components/layout/WorkspaceHeader'
import { dateLabel, moneyLabel, numberLabel } from '../../lib/format'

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
  change: (id: string) => void
}) {
  const [entry, setEntry] = useState(profile?.household_id ?? id)
  const [error, setError] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = entry.trim()
    if (!/^[0-9]{1,32}$/.test(value)) {
      setError('Enter a household ID with 1–32 digits.')
      return
    }
    setError('')
    change(value)
  }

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
            Search by household ID. You can enter 10 or its full source ID, 0010.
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
        <form onSubmit={submit} noValidate>
          <div className="flex flex-wrap items-end gap-2">
            <label className={label}>
              Household ID
              <input
                className={control}
                value={entry}
                inputMode="numeric"
                maxLength={32}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'household-id-error' : undefined}
                onChange={(event) => {
                  setEntry(event.target.value)
                  setError('')
                }}
              />
            </label>
            <button type="submit" className={primary}>
              Change household
            </button>
          </div>
          {error && (
            <p id="household-id-error" role="alert" className="mt-2 text-sm text-error">
              {error}
            </p>
          )}
        </form>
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

function HistorySummary({ data }: { data?: PurchaseHistory }) {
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
  page,
  pageSize,
  update,
}: {
  data?: PurchaseHistory
  page: number
  pageSize: number
  update: (page: number, size: number) => void
}) {
  const total = data?.counts.result_count ?? 0
  const first = (page - 1) * pageSize + 1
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
        viewportLabel="Purchase records"
        busy={!data}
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
        {data && data.rows.length === 0 && (
          <tr>
            <td colSpan={Object.keys(columns).length} className="text-muted">
              {total
                ? 'This page has no records. Go to the first page to continue.'
                : 'No purchase records match these filters.'}
            </td>
          </tr>
        )}
      </DataTable>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <p role="status" className="text-muted">
          {!data
            ? 'Loading purchase records…'
            : data.rows.length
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
            disabled={!data || page === 1}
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
            disabled={!data || page >= last}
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
  const pageEntry = Number(search.get('page'))
  const page =
    Number.isSafeInteger(pageEntry) && pageEntry >= 1 && pageEntry <= 10000000 ? pageEntry : 1
  const pageSize =
    pageSizes.find((size) => size === Number(search.get('page_size'))) ?? pageSizes[0]
  const loadProfile = useCallback(
    (signal: AbortSignal) => getHousehold(householdId, signal),
    [householdId],
  )
  const loadHistory = useCallback(
    (signal: AbortSignal) =>
      getPurchaseHistory(
        householdId,
        { start, end, region, preset, year, page, page_size: pageSize },
        signal,
      ),
    [householdId, start, end, region, preset, year, page, pageSize],
  )
  const profileRequest = useRequest(loadProfile)
  const historyRequest = useRequest(loadHistory)
  const profile = profileRequest.result?.data?.profile
  const issue = profileRequest.result?.data?.message
  const data = historyRequest.result?.data
  const historyError = historyRequest.result?.error
  const filterKey = JSON.stringify([householdId, start, end, region, preset, year])
  const selectedFilters: PurchaseFilters = { start, end, region, preset, year, page_size: pageSize }

  function apply(filters: PurchaseFilters) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(filters)) {
      if (value != null) params.set(key, String(value))
    }
    if (params.toString() === search.toString()) historyRequest.retry()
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
      <HouseholdSelector
        key={householdId}
        id={householdId}
        profile={profile}
        change={(id) => {
          if (id === householdId) {
            profileRequest.retry()
            historyRequest.retry()
          } else navigate(householdPurchasePath(id))
        }}
      />
      {(issue || profileRequest.result?.error || historyError) && (
        <Panel className="flex flex-wrap items-center gap-3 text-sm">
          <p role="alert" className="text-error">
            {issue ??
              (profileRequest.result?.error
                ? 'Could not load the household.'
                : 'Could not load purchase records.')}
          </p>
          {!issue && (
            <button
              type="button"
              className={secondary}
              onClick={() => {
                if (profileRequest.result?.error) profileRequest.retry()
                if (historyError) historyRequest.retry()
              }}
            >
              Retry
            </button>
          )}
        </Panel>
      )}
      {!issue && !profileRequest.result?.error && (
        <>
          {!historyError && <HistorySummary data={data} />}
          <HistoryFilters
            key={filterKey}
            applied={selectedFilters}
            suggestedYear={profile?.counts.last_purchase_date?.slice(0, 4)}
            apply={apply}
          />
          {!historyError && (
            <PurchaseRecords
              data={data}
              page={page}
              pageSize={pageSize}
              update={(next, size) => apply({ ...selectedFilters, page: next, page_size: size })}
            />
          )}
          {data && (
            <p className="rounded-lg bg-nav-selected px-3 py-2 text-sm text-nav">
              Observed data · Households, Transactions, and Products
              {data.counts.first_purchase_date &&
                data.counts.last_purchase_date &&
                ` · ${dateLabel(data.counts.first_purchase_date)} – ${dateLabel(data.counts.last_purchase_date)}`}
            </p>
          )}
        </>
      )}
    </div>
  )
}
