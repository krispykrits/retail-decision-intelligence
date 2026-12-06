import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getCommodityDemand,
  getForecastOverview,
  getForecastRun,
  getForecastSeries,
  type ForecastOverview,
  type ForecastRun,
  type ForecastSeries,
  type ForecastWeek,
} from '../api/forecastOutlook'
import { SessionContext } from '../auth/session'
import { DemandOutlookPage } from '../features/forecast-studio/DemandOutlookPage'

vi.mock('../api/forecastOutlook', () => ({
  getCommodityDemand: vi.fn(),
  getForecastOverview: vi.fn(),
  getForecastRun: vi.fn(),
  getForecastSeries: vi.fn(),
}))

const summary = {
  id: 'saved-run',
  commodity: 'PRODUCE',
  region: null,
  checked_at: '2026-11-12T13:00:00Z',
  as_of: '2020-06-28',
  status: 'completed',
  model_version: 'ridge-lag-holiday-v2',
  transaction_version: 2,
  product_version: 1,
  calendar_version: 'opm-v1',
} as const
const coverage = {
  first_purchase: '2018-08-20',
  last_purchase: '2020-06-28',
  first_complete_week: '2018-08-20',
  last_complete_week_end: '2020-06-28',
  complete_weeks: 96,
  weeks_with_purchases: 96,
}
const point: ForecastWeek = {
  horizon: 1,
  model: 'ridge',
  week_start: '2020-06-29',
  forecast: 120,
  average_miss: 12,
  baseline_average_miss: 22,
  lower: 100,
  upper: 140,
}
const baseline: ForecastWeek = {
  ...point,
  horizon: 2,
  model: 'seasonal_naive',
  week_start: '2020-07-06',
  forecast: 150,
  average_miss: 19,
  baseline_average_miss: 19,
}
const trend: ForecastSeries = {
  commodity: summary.commodity,
  region: null,
  as_of: summary.as_of,
  run: summary,
  horizon: null,
  observed: [{ week_start: '2020-06-22', units: 110 }],
  forecast: [point, baseline],
  reason: 'Forecasts start after the saved cutoff.',
}
const overview: ForecastOverview = {
  commodities: ['PRODUCE', 'DAIRY'],
  regions: ['CENTRAL'],
  commodity: 'PRODUCE',
  region: null,
  coverage,
  runs: [summary],
}
const details: ForecastRun = {
  ...summary,
  projection: {
    coverage,
    points: [point, baseline].map((row) => ({
      ...row,
      inputs: {
        last_week_units: 110,
        trailing_four_week_average: 112,
        seasonal_reference_week: '2019-07-01',
        seasonal_reference_units: 150,
        holiday_calendar_covered: true,
        holidays: row.horizon === 1 ? [{ date: '2020-07-03', name: 'Independence Day' }] : [],
      },
    })),
  },
  evaluation: {
    status: 'completed',
    reason: 'Compared against recorded weeks.',
    horizons: [
      {
        horizon: 1,
        average_miss: 12,
        baseline_average_miss: 22,
        overall_error_percent: 11,
        baseline_overall_error_percent: 20,
        symmetric_error_percent: 10,
        baseline_symmetric_error_percent: 22,
        weeks_tested: 1,
        first_training_week: '2018-08-20',
        last_training_week_end: '2020-06-14',
        training_samples_min: 40,
        training_samples_max: 40,
        points: [
          {
            week_start: '2020-06-15',
            forecast_cutoff: '2020-06-14',
            actual: 109,
            forecast: 121,
            baseline: 87,
          },
        ],
      },
    ],
  },
}

function show(path = '/forecast?horizon=1') {
  return render(
    <SessionContext.Provider
      value={{
        account: {
          id: 'analyst',
          email: 'analyst@example.com',
          display_name: 'Analyst',
          roles: ['Analyst'],
        },
        status: 'ready',
        refresh: vi.fn(),
        logout: vi.fn(),
      }}
    >
      <MemoryRouter initialEntries={[path]}>
        <DemandOutlookPage />
      </MemoryRouter>
    </SessionContext.Provider>,
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getForecastOverview).mockResolvedValue(overview)
  vi.mocked(getForecastSeries).mockResolvedValue(trend)
  vi.mocked(getForecastRun).mockResolvedValue(details)
  vi.mocked(getCommodityDemand).mockResolvedValue({
    from_date: '2020-05-04',
    to_date: summary.as_of,
    items: [
      { commodity: 'PRODUCE', units: 1200 },
      { commodity: 'DAIRY', units: 700 },
    ],
  })
})

describe('Demand Outlook', () => {
  it('shows observed, predicted and seasonal values with run evidence and holiday context', async () => {
    const user = userEvent.setup()
    show()
    const chart = await screen.findByRole('group', { name: 'Observed and forecast weekly demand' })
    expect(within(chart).getByRole('button', { name: 'Observed, Jun 22, 110' })).toBeVisible()
    expect(within(chart).getByRole('button', { name: 'Forecast, Jun 29, 120' })).toBeVisible()
    expect(
      await within(chart).findByRole('button', { name: 'Seasonal baseline, Jun 29, 150' }),
    ).toBeVisible()
    await user.hover(within(chart).getByRole('button', { name: 'Observed, Jun 22, 110' }))
    const plot = within(screen.getByRole('figure'))
    const observedTooltip = await plot.findByRole('tooltip')
    expect(observedTooltip).toHaveTextContent('110')
    expect(observedTooltip).not.toHaveTextContent(/Forecast|Seasonal baseline|Unavailable/)
    await user.unhover(within(chart).getByRole('button', { name: 'Observed, Jun 22, 110' }))
    await user.hover(within(chart).getByRole('button', { name: 'Forecast, Jun 29, 120' }))
    const forecastTooltip = await plot.findByRole('tooltip')
    expect(forecastTooltip).toHaveTextContent('120')
    expect(forecastTooltip).toHaveTextContent('150')
    expect(forecastTooltip).not.toHaveTextContent(/Observed|Unavailable/)
    expect(screen.getByText('12 units')).toBeVisible()
    expect(screen.getByText('11%')).toBeVisible()
    expect(screen.getByText(/Jun 15, 2020 – Jun 21, 2020/)).toBeVisible()
    expect(screen.getByText(summary.model_version)).toBeVisible()
    expect(screen.getByText('Independence Day · Jul 3, 2020')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Open Forecast Accuracy' })).toHaveAttribute(
      'href',
      '/forecast/accuracy?commodity=PRODUCE&horizon=1&check_id=saved-run',
    )
  })

  it('uses the exact selected run and reuses it when changing the horizon', async () => {
    const user = userEvent.setup()
    show()
    await screen.findByRole('group', { name: 'Observed and forecast weekly demand' })
    await user.selectOptions(screen.getByRole('combobox', { name: 'Saved forecast' }), summary.id)
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))
    await screen.findByRole('group', { name: 'Observed and forecast weekly demand' })
    expect(getForecastSeries).toHaveBeenLastCalledWith(
      expect.objectContaining({ run_id: summary.id }),
      expect.any(AbortSignal),
    )
    expect(getCommodityDemand).toHaveBeenCalledOnce()
    const requests = vi.mocked(getForecastSeries).mock.calls.length
    await user.selectOptions(screen.getByRole('combobox', { name: 'How far ahead' }), '2')
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))
    const evidence = screen.getByRole('region', { name: 'Forecast evidence' })
    expect(await within(evidence).findByText('150 units')).toBeVisible()
    expect(within(evidence).getByText('Seasonal baseline', { exact: true })).toBeVisible()
    expect(getForecastSeries).toHaveBeenCalledTimes(requests)
  })

  it('uses an observed-only chart when the saved run is unavailable in the selected scope', async () => {
    vi.mocked(getForecastSeries).mockResolvedValue({
      ...trend,
      run: null,
      forecast: [],
      region: 'CENTRAL',
      reason: 'This forecast is unavailable for the selected filters or current purchase data.',
    })
    show('/forecast?commodity=PRODUCE&region=CENTRAL&run_id=old-run')
    const chart = await screen.findByRole('group', { name: 'Observed weekly demand' })
    expect(within(chart).getByRole('button', { name: 'Observed, Jun 22, 110' })).toBeVisible()
    expect(within(chart).queryByRole('button', { name: /^Forecast,/ })).not.toBeInTheDocument()
    expect(
      screen.getByText(/unavailable for the selected filters or current purchase data/),
    ).toBeVisible()
    expect(getForecastRun).not.toHaveBeenCalled()
    expect(getCommodityDemand).toHaveBeenCalledWith('CENTRAL', expect.any(AbortSignal))
  })
})
