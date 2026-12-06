import { Link } from 'react-router-dom'
import type { ForecastRun, ForecastWeek } from '../../api/forecastOutlook'
import { externalFactorsPath, forecastAccuracyPath } from '../../app/workspaces'
import { Panel, PanelHeading } from '../../components/Panel'
import { dateAfter, dateLabel, numberLabel } from '../../lib/format'

const numbers = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
const units = (value: number) => `${numbers.format(value)} units`

export function OutlookEvidence({
  run,
  point,
  horizon,
  search,
  detailError,
  retry,
}: {
  run?: ForecastRun | null
  point?: ForecastWeek
  horizon: number
  search: string
  detailError?: boolean
  retry: () => void
}) {
  const evidence = run?.evaluation.horizons?.find((item) => item.horizon === horizon)
  const baseline = point?.model === 'seasonal_naive'
  const overallError = baseline
    ? evidence?.baseline_overall_error_percent
    : evidence?.overall_error_percent
  const first = evidence?.points[0]
  const last = evidence?.points.at(-1)

  return (
    <Panel aria-labelledby="outlook-evidence">
      <PanelHeading
        id="outlook-evidence"
        title="Forecast evidence"
        icon="checklist"
        className="relative"
      >
        Forecast errors come from predicting later weeks using only information available at each
        cutoff.
      </PanelHeading>
      {point ? (
        <>
          <dl className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-2">
            <div className="rounded-lg bg-canvas px-3 py-2">
              <dt className="text-xs font-medium text-muted">
                Forecast · Week of {dateLabel(point.week_start)}
              </dt>
              <dd className="mt-1 text-lg font-semibold text-ink tabular-nums">
                {units(point.forecast)}
              </dd>
              <dd className="text-xs text-muted">
                {baseline ? 'Seasonal baseline' : 'Ridge regression'}
              </dd>
            </div>
            <div className="rounded-lg bg-canvas px-3 py-2">
              <dt className="text-xs font-medium text-muted">Estimated range</dt>
              <dd className="mt-1 text-lg font-semibold text-ink tabular-nums">
                {numbers.format(point.lower)}–{units(point.upper)}
              </dd>
              <dd className="text-xs text-muted">Based on historical backtest errors</dd>
            </div>
            <div className="rounded-lg bg-canvas px-3 py-2">
              <dt className="text-xs font-medium text-muted">Average weekly miss</dt>
              <dd className="mt-1 text-lg font-semibold text-ink tabular-nums">
                {units(point.average_miss)}
              </dd>
              <dd className="text-xs text-muted">
                Seasonal baseline · {units(point.baseline_average_miss)}
              </dd>
            </div>
          </dl>
          <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 border-t border-line pt-3 text-sm">
            {evidence && (
              <div>
                <dt className="text-xs text-muted">Overall error (WAPE)</dt>
                <dd className="mt-1 font-semibold tabular-nums">
                  {overallError == null ? 'Unavailable' : `${numbers.format(overallError)}%`}
                </dd>
              </div>
            )}
            {evidence && first && last && (
              <div>
                <dt className="text-xs text-muted">Rolling backtest</dt>
                <dd className="mt-1 font-semibold tabular-nums">
                  {dateLabel(first.week_start)} – {dateAfter(last.week_start, 6)} ·{' '}
                  {numberLabel(evidence.weeks_tested)} weeks
                </dd>
              </div>
            )}
            {run && (
              <div>
                <dt className="text-xs text-muted">Model version</dt>
                <dd className="mt-1 font-semibold wrap-anywhere">{run.model_version}</dd>
              </div>
            )}
          </dl>
        </>
      ) : (
        <p className="mt-3 text-sm text-muted">Choose a completed run to see forecast evidence.</p>
      )}
      {detailError && (
        <div className="mt-2 flex flex-wrap gap-2 text-sm">
          <p role="alert" className="text-error">
            Backtest details couldn’t be loaded.
          </p>
          <button type="button" onClick={retry} className="font-semibold text-link hover:underline">
            Retry details
          </button>
        </div>
      )}
      <Link
        to={{ pathname: forecastAccuracyPath, search }}
        className="mt-3 inline-block text-sm font-semibold text-link hover:underline"
      >
        Open Forecast Accuracy <span aria-hidden="true">→</span>
      </Link>
    </Panel>
  )
}

export function PlanningContext({
  run,
  horizon,
  externalSearch,
}: {
  run?: ForecastRun | null
  horizon: number
  externalSearch: string
}) {
  const point = run?.projection.points?.find((point) => point.horizon === horizon)
  const inputs = point?.inputs
  return (
    <Panel aria-labelledby="outlook-context" className="flex flex-col">
      <PanelHeading
        id="outlook-context"
        title="Planning context"
        icon="calendar"
        className="relative"
      >
        Review holiday dates in the selected forecast week.
      </PanelHeading>
      <div className="mt-3 space-y-2 text-sm">
        {inputs?.holiday_calendar_covered ? (
          inputs.holidays.length ? (
            <ul className="space-y-1">
              {inputs.holidays.map(({ date, name }) => (
                <li key={date}>
                  {name} · {dateLabel(date)}
                </li>
              ))}
            </ul>
          ) : (
            <p>No federal holidays in the selected week.</p>
          )
        ) : (
          <p className="text-muted">
            {inputs
              ? 'The saved calendar does not cover the selected week.'
              : 'Holiday context appears with a completed forecast.'}
          </p>
        )}
        {inputs?.holiday_calendar_covered && (
          <p className="text-xs text-muted">
            {point?.model === 'ridge'
              ? 'The Ridge model used the holiday count for this week.'
              : 'The seasonal baseline uses recorded demand from 52 weeks earlier.'}
          </p>
        )}
      </div>
      <div className="mt-auto pt-3">
        <Link
          to={{ pathname: externalFactorsPath, search: externalSearch }}
          className="inline-block text-sm font-semibold text-link hover:underline"
        >
          Review External Factors <span aria-hidden="true">→</span>
        </Link>
      </div>
    </Panel>
  )
}
