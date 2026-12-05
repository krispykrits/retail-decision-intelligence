import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { HouseholdProfile, PurchaseFilters, PurchaseScope } from '../../api/households'
import { householdProfilePath, householdPurchasePath } from '../../app/workspaces'
import { Panel, PanelHeading } from '../../components/Panel'
import { dateLabel } from '../../lib/format'

import { presetName, regions, scopeSearch } from './householdScope'
const control = 'w-full min-w-0 rounded-lg border border-field-line bg-surface px-3 py-2 text-sm'
const label = 'grid min-w-0 gap-1 text-xs font-medium text-nav'
const primary = 'rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-link'
const secondary =
  'rounded-lg border border-field-line px-3 py-2 text-sm font-semibold text-link hover:bg-nav-hover disabled:opacity-50'

export function HouseholdTabs({
  id,
  scope,
  active,
}: {
  id: string
  scope: PurchaseScope
  active: 'profile' | 'purchases'
}) {
  return (
    <nav aria-label="Household views" className="flex overflow-x-auto border-b border-line">
      {(
        [
          ['profile', 'Profile & Summary', householdProfilePath(id)],
          ['purchases', 'Purchase History', householdPurchasePath(id)],
        ] as const
      ).map(([key, title, path]) => (
        <Link
          key={key}
          to={{ pathname: path, search: scopeSearch(scope) }}
          aria-current={active === key ? 'page' : undefined}
          className={`inline-block border-b-2 px-3 py-2 text-sm font-semibold whitespace-nowrap ${active === key ? 'border-brand text-link' : 'border-transparent text-muted'}`}
        >
          {title}
        </Link>
      ))}
    </nav>
  )
}

export function HouseholdSelector({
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
            Find a household by ID or shopping activity.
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

export function HouseholdScopeFilters({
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
        aria-label="Household date and region filters"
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
