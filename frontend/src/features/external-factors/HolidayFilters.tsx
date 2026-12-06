import { useState, type FormEvent } from 'react'
import type { ExternalQuery } from '../../api/externalFactors'
import { regions } from '../customer-value/cohortQuery'

const field =
  'min-w-0 rounded-lg border border-field-line bg-surface px-3 py-2 text-sm font-normal text-ink'
const label = 'grid min-w-0 gap-1 text-xs font-semibold text-nav'
const dayMs = 86400000
const maxDays = 1096

export function HolidayFilters({
  query,
  commodities,
  apply,
}: {
  query: ExternalQuery
  commodities?: string[]
  apply: (query: ExternalQuery) => void
}) {
  const [error, setError] = useState('')
  const options =
    query.commodity && !commodities?.includes(query.commodity)
      ? [query.commodity, ...(commodities ?? [])]
      : (commodities ?? [])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const from = String(form.get('from_date') ?? '')
    const to = String(form.get('to_date') ?? '')
    if (from && to) {
      const days = (Date.parse(to) - Date.parse(from)) / dayMs + 1
      if (days < 1 || days > maxDays) {
        setError(
          days < 1
            ? 'Choose an end date on or after the start date.'
            : 'Choose a range of up to 1,096 days.',
        )
        return
      }
    }
    const region = regions.find((value) => value === form.get('region'))
    apply({
      from_date: from || undefined,
      to_date: to || undefined,
      commodity: String(form.get('commodity') || '') || undefined,
      region,
      metric: form.get('metric') === 'spend' ? 'spend' : undefined,
      window: Number(form.get('window')),
    })
  }

  return (
    <form
      aria-label="Holiday analysis filters"
      className="flex flex-wrap items-end gap-3"
      onSubmit={submit}
      onChange={() => setError('')}
    >
      <label className={label}>
        Start date
        <input
          type="date"
          name="from_date"
          className={field}
          defaultValue={query.from_date ?? ''}
        />
      </label>
      <label className={label}>
        End date
        <input type="date" name="to_date" className={field} defaultValue={query.to_date ?? ''} />
      </label>
      <label className={`${label} max-w-full`}>
        Commodity
        <select
          name="commodity"
          className={`${field} max-w-44`}
          defaultValue={query.commodity ?? ''}
        >
          <option value="">All commodities</option>
          {options.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      </label>
      <label className={label}>
        Store region
        <select name="region" className={field} defaultValue={query.region ?? ''}>
          <option value="">All regions</option>
          {regions.map((region) => (
            <option key={region}>{region}</option>
          ))}
        </select>
      </label>
      <label className={label}>
        Measure
        <select name="metric" className={field} defaultValue={query.metric ?? 'units'}>
          <option value="units">Net units sold</option>
          <option value="spend">Net spend</option>
        </select>
      </label>
      <label className={label}>
        Holiday window
        <select name="window" className={field} defaultValue={query.window ?? 3}>
          <option value="3">3 days on each side</option>
          <option value="2">2 days on each side</option>
          <option value="1">1 day on each side</option>
          <option value="0">Holiday only</option>
        </select>
      </label>
      <div className="flex items-center gap-2">
        <button
          type="submit"
          className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-link"
        >
          Apply filters
        </button>
        <button
          type="reset"
          className="rounded-lg px-2 py-2 text-sm font-semibold text-link hover:bg-nav-hover"
          onClick={() => {
            setError('')
            apply({})
          }}
        >
          Reset
        </button>
      </div>
      {error && (
        <p role="alert" className="w-full text-sm text-error">
          {error}
        </p>
      )}
    </form>
  )
}
