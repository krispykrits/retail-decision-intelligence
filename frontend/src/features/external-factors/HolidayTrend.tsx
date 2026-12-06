import { useState } from 'react'
import type { ExternalImpact, ExternalMetric } from '../../api/externalFactors'
import { DataTable } from '../../components/DataTable'
import { Panel, PanelHeading } from '../../components/Panel'
import { TrendChart } from '../../components/TrendChart'
import { dateLabel } from '../../lib/format'
import { measureFormat } from './measureFormat'

const dayMs = 86400000

export function HolidayTrend({
  data,
  window: days,
  metric,
}: {
  data: ExternalImpact
  window: number
  metric: ExternalMetric
}) {
  const [selectedDate, setSelectedDate] = useState('')
  const events = data.comparisons
  const event =
    events.find(({ holiday }) => holiday.date === selectedDate) ??
    events.find(({ comparison }) => comparison) ??
    events[0]
  const format = measureFormat(metric)
  const holiday = event?.holiday
  const dayIndex = (date: string) =>
    days + (Date.parse(date) - Date.parse(holiday?.date ?? '')) / dayMs
  const observed = holiday
    ? data.daily
        .map((entry) => ({ ...entry, index: dayIndex(entry.date) }))
        .filter(({ index }) => index >= 0 && index <= days * 2)
    : []
  const baseline = event?.matched_days ?? []
  const measure = metric === 'spend' ? 'Net spend' : 'Net units sold'

  return (
    <Panel aria-labelledby="holiday-trend">
      <PanelHeading
        id="holiday-trend"
        title="Demand around holidays"
        icon="/forecast"
        className="relative"
      >
        View recorded demand near a federal observance and compare it with nearby matching weekdays.
      </PanelHeading>
      {holiday ? (
        <>
          <label className="mt-3 grid gap-1 text-xs font-semibold text-nav">
            Observed holiday
            <select
              className="w-full rounded-lg border border-field-line bg-surface px-3 py-2 text-sm font-normal text-ink"
              value={holiday.date}
              onChange={(e) => setSelectedDate(e.target.value)}
            >
              {events.map(({ holiday }) => (
                <option key={holiday.date} value={holiday.date}>
                  {holiday.name} · {dateLabel(holiday.date)}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-3">
            {observed.length ? (
              <TrendChart
                key={holiday.date}
                label={`${measure} around ${holiday.name}`}
                format={format}
                referenceIndex={days}
                ticks={Array.from({ length: days * 2 + 1 }, (_, index) => ({
                  index,
                  label:
                    index === days ? 'Holiday' : `${index > days ? '+' : ''}${index - days} days`,
                }))}
                series={[
                  {
                    id: 'current',
                    label: measure,
                    points: observed.map(({ index, value, date, holiday: name }) => ({
                      index,
                      value: Number(value),
                      label: name ? `${dateLabel(date)} · ${name}` : dateLabel(date),
                    })),
                  },
                  ...(baseline.length
                    ? [
                        {
                          id: 'prior',
                          label: 'Matched weekdays',
                          dashed: true,
                          points: baseline.map(({ date, baseline }) => ({
                            index: dayIndex(date),
                            value: Number(baseline),
                            label: dateLabel(date),
                          })),
                        },
                      ]
                    : []),
                ]}
              />
            ) : (
              <p className="text-sm text-muted">
                No purchases were recorded in this holiday window.
              </p>
            )}
          </div>
          {baseline.length ? (
            <details className="mt-3 border-t border-line pt-3" key={holiday.date}>
              <summary className="cursor-pointer text-sm font-semibold text-link">
                View matched dates
              </summary>
              <DataTable
                columns={{
                  day: 'Window date',
                  observed: 'Recorded',
                  dates: 'Matching dates',
                  baseline: 'Matched average',
                }}
                viewportClassName="mt-3"
                viewportLabel="Matched dates and values"
              >
                {baseline.map((match) => (
                  <tr key={match.date} className="even:bg-canvas/70">
                    <th scope="row" className="font-semibold whitespace-nowrap">
                      {dateLabel(match.date)}
                    </th>
                    <td>{format(match.observed)}</td>
                    <td className="whitespace-nowrap">
                      {match.comparison_dates.map(dateLabel).join(' · ')}
                    </td>
                    <td>{format(match.baseline)}</td>
                  </tr>
                ))}
              </DataTable>
            </details>
          ) : (
            <p className="mt-3 text-sm text-muted">
              A matched comparison is unavailable for this holiday window.
            </p>
          )}
        </>
      ) : (
        <p className="mt-3 text-sm text-muted">
          {data.source.status === 'unavailable'
            ? 'The holiday calendar is unavailable. Check the calendar source below.'
            : 'There are no covered federal holidays in the selected dates.'}
        </p>
      )}
    </Panel>
  )
}
