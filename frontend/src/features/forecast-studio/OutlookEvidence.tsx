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
        <dl className="mt-3 divide-y divide-line text-sm">
          {[
            ['Forecast week', dateLabel(point.week_start)],
            [
              'Selected forecast',
              `${baseline ? 'Seasonal baseline' : 'Ridge regression'} · ${units(point.forecast)}`,
            ],
            ['Average weekly miss', units(point.average_miss)],
            ['Seasonal baseline miss', units(point.baseline_average_miss)],
            ['Estimated range', `${units(point.lower)} to ${units(point.upper)}`],
            ...(evidence
              ? [
                  [
                    'Overall error (WAPE)',
                    overallError == null ? 'Unavailable' : `${numbers.format(overallError)}%`,
                  ],
                ]
              : []),
            ...(evidence && first && last
              ? [
                  [
                    'Rolling backtest',
                    `${dateLabel(first.week_start)} – ${dateAfter(last.week_start, 6)} · ${numberLabel(evidence.weeks_tested)} weeks`,
                  ],
                ]
              : []),
            ...(run ? [['Model version', run.model_version]] : []),
          ].map(([label, value]) => (
            <div key={label} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2">
              <dt className="text-muted">{label}</dt>
              <dd className="font-semibold wrap-anywhere tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-3 text-sm text-muted">Choose a completed run to see forecast evidence.</p>
      )}
      {point && (
        <p className="mt-2 text-xs text-muted">The range uses historical backtest errors.</p>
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
    <Panel aria-labelledby="outlook-context">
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
        <Link
          to={{ pathname: externalFactorsPath, search: externalSearch }}
          className="inline-block font-semibold text-link hover:underline"
        >
          Review External Factors <span aria-hidden="true">→</span>
        </Link>
      </div>
    </Panel>
  )
}
