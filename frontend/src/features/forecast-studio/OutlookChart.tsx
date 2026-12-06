import type { ForecastRun, ForecastSeries } from '../../api/forecastOutlook'
import { Panel, PanelHeading } from '../../components/Panel'
import { TrendChart } from '../../components/TrendChart'
import { numberLabel } from '../../lib/format'

const dayMs = 86400000
const weekMs = dayMs * 7
const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})

export function OutlookChart({
  series: data,
  run,
  horizon,
}: {
  series: ForecastSeries
  run?: ForecastRun | null
  horizon: number
}) {
  const lastObserved = data.observed.at(-1)
  const cutoff = data.run?.as_of
    ? Date.parse(data.run.as_of)
    : lastObserved
      ? Date.parse(lastObserved.week_start) + 6 * dayMs
      : null
  const observedStart = cutoff === null ? 0 : cutoff - 55 * dayMs
  const first = data.observed[0]
  const start = first ? Math.max(Date.parse(first.week_start), observedStart) : observedStart
  const indexOf = (week: string) => Math.round((Date.parse(week) - start) / weekMs)
  const lastActualIndex = cutoff === null ? 0 : Math.floor((cutoff - start) / weekMs)
  const observed = data.observed.filter(({ week_start }) => indexOf(week_start) >= 0)
  const forecast = run === null ? [] : data.forecast.filter((week) => week.horizon <= horizon)
  const baseline =
    run?.projection.points?.filter((week) =>
      forecast.some(({ week_start }) => week_start === week.week_start),
    ) ?? []
  const lastForecast = forecast.at(-1)
  const end = lastForecast ? indexOf(lastForecast.week_start) : lastActualIndex
  const ticks = Array.from({ length: end + 1 }, (_, index) => ({
    index,
    label: dateFormat.format(start + index * weekMs),
  }))

  return (
    <Panel aria-labelledby="outlook-chart">
      <PanelHeading
        id="outlook-chart"
        title={`Weekly demand · ${data.commodity}`}
        icon="/forecast"
        className="relative"
      >
        Weekly net units include returns and adjustments. Forecasts start after the saved cutoff.
      </PanelHeading>
      {observed.length || forecast.length ? (
        <>
          <div className="mt-3">
            <TrendChart
              key={`${data.commodity}/${data.region ?? ''}/${data.run?.id ?? ''}/${horizon}`}
              label={
                forecast.length ? 'Observed and forecast weekly demand' : 'Observed weekly demand'
              }
              format={numberLabel}
              ticks={ticks}
              referenceIndex={forecast.length ? lastActualIndex + 0.5 : undefined}
              plotClassName="max-w-3xl"
              hideMissingTooltipValues
              series={[
                {
                  id: 'observed',
                  label: 'Observed',
                  points: observed.map(({ week_start, units }) => ({
                    index: indexOf(week_start),
                    value: units,
                    label: dateFormat.format(Date.parse(week_start)),
                  })),
                },
                ...(baseline.length
                  ? [
                      {
                        id: 'baseline',
                        label: 'Seasonal baseline',
                        dashed: true,
                        points: baseline.map(({ week_start, inputs }) => ({
                          index: indexOf(week_start),
                          value: inputs.seasonal_reference_units,
                          label: dateFormat.format(Date.parse(week_start)),
                        })),
                      },
                    ]
                  : []),
                ...(forecast.length
                  ? [
                      {
                        id: 'forecast',
                        label: 'Forecast',
                        dashed: true,
                        color: 'text-violet-700',
                        points: forecast.map(({ week_start, forecast }) => ({
                          index: indexOf(week_start),
                          value: forecast,
                          label: dateFormat.format(Date.parse(week_start)),
                        })),
                      },
                    ]
                  : []),
              ]}
            />
          </div>
          <p className="mt-3 text-xs text-muted">Weeks start Monday. Partial weeks are excluded.</p>
        </>
      ) : (
        <p className="mt-3 text-sm text-muted">
          No complete weeks of recorded demand for this selection.
        </p>
      )}
    </Panel>
  )
}
