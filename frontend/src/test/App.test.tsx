import { render as renderView, screen, within } from '@testing-library/react'
import { StrictMode, type ReactNode } from 'react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { App } from '../app/App'
import { TrendChart } from '../components/TrendChart'
import { SessionContext } from '../auth/session'
import { getDashboard, getDashboardTrend, type Dashboard } from '../api/dashboard'
import { getForecastAccuracy, type AccuracyOverview } from '../api/forecastAccuracy'
import {
  getChooserSummary,
  getHousehold,
  getHouseholdChoices,
  getPurchaseRows,
  getPurchaseSummary,
  type HouseholdProfile,
} from '../api/households'
import { getRetention } from '../api/retention'
import { getDatasets, getImportHistory, uploadCsv, type ImportResult } from '../api/imports'

const emptyDashboard: Dashboard = {
  options: { first_date: null, last_date: null, regions: [], departments: [] },
  summary: {
    current: null,
    prior: null,
    current_period: null,
    prior_period: null,
    changes: {},
    cohorts: null,
    inactivity: null,
    sparkline: [],
    source_version: 0,
  },
  trend: {
    metric: 'spend',
    grain: 'day',
    current_period: null,
    prior_period: null,
    current: [],
    prior: [],
  },
  breakdown: { dimension: 'department', current_period: null, prior_period: null, rows: [] },
  signals: { items: [] },
}

vi.mock('../api/dashboard', () => ({ getDashboard: vi.fn(), getDashboardTrend: vi.fn() }))
vi.mocked(getDashboard).mockResolvedValue(emptyDashboard)

vi.mock('../api/retention', () => ({ getRetention: vi.fn() }))

vi.mock('../api/forecastAccuracy', () => ({ getForecastAccuracy: vi.fn() }))

const accuracy: AccuracyOverview = {
  commodities: ['PRODUCE'],
  regions: ['CENTRAL'],
  commodity: 'PRODUCE',
  region: null,
  coverage: {
    first_purchase: '2018-08-17',
    last_purchase: '2020-08-15',
    first_complete_week: '2018-08-20',
    last_complete_week_end: '2020-08-09',
    complete_weeks: 103,
    weeks_with_purchases: 103,
  },
  observed: [{ week_start: '2018-08-20', units: 120 }],
  checks: [],
  selected: null,
}
vi.mocked(getForecastAccuracy).mockResolvedValue(accuracy)

vi.mock('../api/households', () => ({
  getHousehold: vi.fn(),
  getPurchaseRows: vi.fn(),
  getPurchaseSummary: vi.fn(),
  getHouseholdChoices: vi.fn(),
  getChooserSummary: vi.fn(),
}))

const household: HouseholdProfile = {
  household_id: '0010',
  loyalty_flag: 'Y',
  age_range: 'Unknown',
  marital_status: 'Unknown',
  income_range: 'Unknown',
  homeowner: 'Unknown',
  household_composition: 'Unknown',
  household_size: 'Unknown',
  children: 'Unknown',
  counts: {
    result_count: 11,
    basket_count: 2,
    net_spend: '12.3400',
    net_units: 5,
    first_purchase_date: '2018-08-25',
    last_purchase_date: '2018-12-31',
  },
}
vi.mocked(getHousehold).mockResolvedValue({ profile: household })
vi.mocked(getPurchaseSummary).mockResolvedValue({
  household_id: household.household_id,
  counts: household.counts,
})
vi.mocked(getPurchaseRows).mockImplementation(async (_id, filters) => ({
  household_id: household.household_id,
  rows: [
    {
      line_id: filters.page ?? 1,
      household_id: '0010',
      basket_id: filters.page === 2 ? '00000002' : '00000001',
      purchase_date: '2018-08-25',
      product_id: '00000001',
      department: 'FOOD',
      commodity: 'PRODUCE',
      brand_type: 'PRIVATE',
      natural_organic_flag: 'N',
      store_region: 'EAST',
      spend: '-0.5900',
      units: -1,
      week_number: 34,
      year: 2018,
    },
  ],
}))

vi.mock('../api/imports', () => ({
  getDatasets: vi.fn().mockResolvedValue([]),
  getImportHistory: vi.fn().mockResolvedValue([]),
  pendingImportId: vi.fn().mockReturnValue(null),
  resumeImport: vi.fn(),
  uploadCsv: vi.fn(),
}))

function render(view: ReactNode, administrator = false) {
  return renderView(
    <SessionContext.Provider
      value={{
        account: {
          id: 'test-account',
          email: 'analyst@example.com',
          display_name: 'Retail analyst',
          roles: [administrator ? 'Administrator' : 'Analyst'],
        },
        status: 'ready',
        refresh: vi.fn(),
        logout: vi.fn(),
      }}
    >
      {view}
    </SessionContext.Provider>,
  )
}

const expectedRoutes = [
  ['/command-center', 'Command Center'],
  ['/customers', 'Customer Intelligence'],
  ['/merchandise', 'Merchandise Intelligence'],
  ['/baskets', 'Basket Explorer'],
  ['/forecast', 'Demand Forecasts'],
  ['/households', 'Household 360'],
  ['/data', 'Data Operations'],
] as const

describe('workspace shell', () => {
  it('loads household 10, applies the date preset and pages through the joined rows', async () => {
    const user = userEvent.setup()
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/households/10/purchases']}>
          <App />
        </MemoryRouter>
      </StrictMode>,
    )

    expect(await screen.findByRole('heading', { name: 'Household 0010' })).toBeVisible()
    expect(await screen.findByText('-$0.59')).toBeVisible()
    expect(vi.mocked(getPurchaseRows).mock.calls.filter(([id]) => id === '10')).toHaveLength(1)
    const initialRowsCalls = vi.mocked(getPurchaseRows).mock.calls.length
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))
    expect(getPurchaseRows).toHaveBeenCalledTimes(initialRowsCalls)

    expect(getPurchaseRows).toHaveBeenLastCalledWith(
      '10',
      expect.objectContaining({ page: 1, preset: undefined }),
      expect.any(AbortSignal),
    )

    await user.selectOptions(screen.getByLabelText('Date selection'), 'preset')
    await user.selectOptions(screen.getByLabelText('Region'), 'EAST')
    expect(screen.getByLabelText('Preset year')).toHaveValue(2018)
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))
    await screen.findByText('-$0.59')
    const scope = { preset: 'aug_dec_last_seven_days', region: 'EAST', year: 2018 }
    expect(getPurchaseRows).toHaveBeenLastCalledWith(
      '10',
      expect.objectContaining({ ...scope, page: 1 }),
      expect.any(AbortSignal),
    )

    const summaryCalls = vi.mocked(getPurchaseSummary).mock.calls.length
    const grid = screen.getByRole('region', { name: 'Purchase record rows' })
    expect(
      within(grid).queryByRole('columnheader', { name: 'Household ID' }),
    ).not.toBeInTheDocument()
    const originalPage = vi.mocked(getPurchaseRows).getMockImplementation()!
    let resolvePage!: () => void
    vi.mocked(getPurchaseRows).mockImplementationOnce(async (id, filters, signal) => {
      const data = await originalPage(id, filters, signal)
      return new Promise((resolve) => {
        resolvePage = () => resolve(data)
      })
    })
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(grid).toHaveAttribute('aria-busy', 'true')
    expect(within(grid).getByText('-$0.59')).toBeVisible()
    resolvePage()
    expect(await within(grid).findByText('00000002')).toBeVisible()
    expect(getPurchaseRows).toHaveBeenLastCalledWith(
      '10',
      expect.objectContaining({ ...scope, page: 2 }),
      expect.any(AbortSignal),
    )
    expect(getPurchaseSummary).toHaveBeenCalledTimes(summaryCalls)

    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = true
        },
      },
      close: {
        configurable: true,
        value(this: HTMLDialogElement) {
          this.open = false
        },
      },
    })
    vi.mocked(getChooserSummary).mockResolvedValue({
      result_count: 6,
      with_purchases: 6,
      without_purchases: 1,
      options: { age_range: [], income_range: [], household_size: [] },
    })
    vi.mocked(getHouseholdChoices).mockImplementation(async ({ direction }) => ({
      choices: {
        rows: (direction === 'desc' ? ['0030', '0020'] : ['0020', '0030']).map((id) => ({
          household_id: id,
          loyalty_flag: 'Y' as const,
          last_purchase: null,
          net_spend: '0',
          basket_count: 0,
        })),
      },
    }))
    const beforeOpening = vi.mocked(getHouseholdChoices).mock.calls.length
    await user.click(screen.getByRole('button', { name: 'Change household' }))
    let drawer = within(await screen.findByRole('dialog', { name: 'Choose a household' }))
    await drawer.findByRole('radio', { name: '0020' })
    expect(getHouseholdChoices).toHaveBeenCalledTimes(beforeOpening + 1)
    const rowCalls = vi.mocked(getHouseholdChoices).mock.calls.length
    const statsCalls = vi.mocked(getChooserSummary).mock.calls.length
    await user.click(drawer.getByRole('button', { name: 'Apply filters' }))
    await user.click(drawer.getByRole('button', { name: 'Clear' }))
    expect(getHouseholdChoices).toHaveBeenCalledTimes(rowCalls)
    expect(getChooserSummary).toHaveBeenCalledTimes(statsCalls)

    const idSort = drawer.getByRole('button', { name: 'Household ID' })
    await user.click(idSort)
    expect(drawer.getAllByRole('radio')[0]).toHaveAccessibleName('0030')
    expect(drawer.getByRole('columnheader', { name: 'Household ID' })).toHaveAttribute(
      'aria-sort',
      'descending',
    )
    expect(getHouseholdChoices).toHaveBeenLastCalledWith(
      expect.objectContaining({ direction: 'desc' }),
      expect.any(AbortSignal),
    )
    await user.click(idSort)
    expect(drawer.getAllByRole('radio')[0]).toHaveAccessibleName('0020')
    expect(drawer.getByRole('columnheader', { name: 'Household ID' })).toHaveAttribute(
      'aria-sort',
      'ascending',
    )
    expect(getChooserSummary).toHaveBeenCalledTimes(statsCalls)
    await user.click(await drawer.findByRole('radio', { name: '0020' }))
    await user.click(drawer.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Household 0010' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Change household' }))
    drawer = within(await screen.findByRole('dialog', { name: 'Choose a household' }))
    await drawer.findByText('6 households with purchases')
    const chooserSummaryCalls = vi.mocked(getChooserSummary).mock.calls.length
    await user.click(drawer.getByRole('button', { name: 'Next' }))
    expect(getHouseholdChoices).toHaveBeenLastCalledWith(
      expect.objectContaining({ ...scope, page: 2 }),
      expect.any(AbortSignal),
    )
    expect(getChooserSummary).toHaveBeenCalledTimes(chooserSummaryCalls)

    vi.mocked(getHousehold).mockResolvedValueOnce({
      profile: { ...household, household_id: '0020' },
    })
    await user.click(await drawer.findByRole('radio', { name: '0020' }))
    await user.click(drawer.getByRole('button', { name: 'Open household' }))
    expect(await screen.findByRole('heading', { name: 'Household 0020' })).toBeVisible()
    expect(getPurchaseRows).toHaveBeenLastCalledWith(
      '0020',
      expect.objectContaining({ ...scope, page: 1 }),
      expect.any(AbortSignal),
    )
  })

  it('shows purchase coverage and displays scores only after a completed check is selected', async () => {
    const user = userEvent.setup()
    const check = {
      id: '495e2edd-b20d-4ede-b9a5-d097938ee6f1',
      checked_at: '2020-08-16T00:00:00Z',
      status: 'completed' as const,
    }
    vi.mocked(getForecastAccuracy)
      .mockResolvedValueOnce({ ...accuracy, checks: [check] })
      .mockResolvedValueOnce({
        ...accuracy,
        checks: [check],
        selected: {
          ...check,
          model_version: 'ridge-lag-v1',
          transaction_version: 1,
          product_version: 1,
          evidence: {
            status: 'completed',
            reason: 'Compared the same weeks.',
            horizons: [
              {
                horizon: 2,
                average_miss: 5.5,
                baseline_average_miss: 12,
                overall_error_percent: 5.5,
                baseline_overall_error_percent: 12,
                symmetric_error_percent: 5.6,
                baseline_symmetric_error_percent: 12.8,
                weeks_tested: 1,
                first_training_week: '2018-08-20',
                last_training_week_end: '2020-07-26',
                training_samples_min: 90,
                training_samples_max: 90,
                points: [
                  {
                    week_start: '2020-08-03',
                    forecast_cutoff: '2020-07-26',
                    actual: 100,
                    forecast: 94.5,
                    baseline: 88,
                  },
                ],
              },
            ],
          },
        },
      })

    render(
      <MemoryRouter initialEntries={['/forecast/accuracy']}>
        <App />
      </MemoryRouter>,
    )
    expect(await screen.findByText('103 / 103')).toBeVisible()
    expect(screen.getByRole('group', { name: 'Recorded demand by week' })).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Demand Forecasts' })).toBeVisible()
    expect(screen.getAllByText('Not checked')).toHaveLength(4)
    await user.selectOptions(screen.getByLabelText('How far ahead'), '2')
    await user.selectOptions(screen.getByLabelText('Accuracy check'), check.id)
    await user.click(screen.getByRole('button', { name: 'View results' }))

    expect(
      await screen.findByRole('group', { name: 'Actual demand and forecasts by week' }),
    ).toBeVisible()
    expect(screen.getByText('5.5%')).toBeVisible()
    expect(screen.getByText(/Model ridge-lag-v1/)).not.toBeVisible()
    await user.click(screen.getByText('Technical details'))
    expect(screen.getByText(/Model ridge-lag-v1/)).toBeVisible()
    await user.click(screen.getByRole('link', { name: 'View Forecast Evidence' }))
    expect(await screen.findByRole('heading', { name: 'Forecast Evidence' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Back to Forecast Accuracy' })).toHaveAttribute(
      'href',
      expect.stringContaining('check_id=' + check.id),
    )
  })

  it('shows observed retention and opens a household when a churn model is unavailable', async () => {
    const user = userEvent.setup()
    vi.mocked(getRetention).mockResolvedValueOnce({
      evidence: {
        model: 'churn',
        status: 'not_run',
        reason: 'No evaluated forecast',
        target: 'No purchase in 60 days',
        population: 'Recent shoppers',
        history_days: 180,
        horizon_days: 60,
      },
      as_of: '2020-08-15',
      history_complete: true,
      households: Array.from({ length: 6 }, (_, index) => ({
        household_id: String(1989 + index).padStart(6, '0'),
        segment: 'frequent' as const,
        last_purchase: '2020-04-01',
        recency_days: 136,
        purchase_days_180d: 12,
        net_spend_90d: '0.00',
        churn_risk: null,
      })),
      trend: [{ date: '2020-08-15', active: 0, at_risk: 6, inactive: 0, no_purchase: 0 }],
      segments: [{ segment: 'frequent', active: 0, at_risk: 6, inactive: 0, no_purchase: 0 }],
      risk_threshold: 0.5,
    })
    render(
      <MemoryRouter initialEntries={['/customers/retention']}>
        <App />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Not evaluated')).toBeVisible()
    expect(screen.getByRole('group', { name: 'Observed household activity by date' })).toBeVisible()
    expect(screen.queryByText('Show households with predicted risk')).not.toBeInTheDocument()
    const card = within(screen.getByRole('region', { name: 'At-risk household details' }))
    await user.click(card.getByRole('button', { name: 'Purchase days · 180d' }))
    await user.click(card.getByRole('button', { name: 'Next' }))
    const household = card.getByRole('button', { name: '001994' })
    const requests = vi.mocked(getRetention).mock.calls.length
    await user.click(household)

    expect(card.getByRole('heading', { name: 'Household 001994' })).toBeVisible()
    expect(card.queryByRole('region', { name: 'Retention household results' })).toBeNull()
    const back = card.getByRole('button', { name: '← Back to households' })
    expect(back).toHaveFocus()
    await user.click(back)

    expect(household).toHaveFocus()
    expect(card.getByText('6–6 of 6')).toBeVisible()
    expect(card.getByRole('columnheader', { name: 'Purchase days · 180d' })).toHaveAttribute(
      'aria-sort',
      'descending',
    )
    expect(getRetention).toHaveBeenCalledTimes(requests)

    await user.click(household)
    await user.click(card.getByRole('link', { name: 'Open Household 360' }))
    expect(screen.getByRole('heading', { name: 'Household 360' })).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Household 001994' })).toBeVisible()
    expect(getRetention).toHaveBeenCalledTimes(requests)
  })

  it('opens Command Center by default', async () => {
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Command Center')
    expect(
      await screen.findByRole('heading', { name: 'No transactions imported yet' }),
    ).toBeVisible()
  })

  it.each(expectedRoutes)('supports the %s deep link', (path, title) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
    expect(screen.getByRole('link', { name: title })).toHaveAttribute('aria-current', 'page')
  })

  it('navigates between workspaces', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    )
    await user.click(screen.getByRole('link', { name: 'Data Operations' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Data Operations')
  })

  it('handles an unknown route', () => {
    render(
      <MemoryRouter initialEntries={['/unknown']}>
        <App />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  })
})

describe('Command Center', () => {
  it('highlights the matching trend buckets and keeps their difference after clicking', async () => {
    const user = userEvent.setup()
    render(
      <TrendChart
        label="Spend comparison"
        series={[
          {
            id: 'prior',
            label: 'Prior period',
            points: [{ index: 2, value: 40, label: 'Jul 13–19' }],
          },
          {
            id: 'current',
            label: 'Selected period',
            points: [
              { index: 2, value: 45, label: 'Aug 3–9' },
              { index: 3, value: 20, label: 'Aug 10–16' },
            ],
          },
        ]}
        ticks={[]}
        format={(value) => `$${value.toFixed(2)}`}
      />,
    )

    expect(screen.getByText('$10.00')).toBeInTheDocument()
    expect(screen.getByText('$30.00')).toBeInTheDocument()

    const prior = screen.getByRole('button', { name: /Prior period, Jul 13–19/ })
    const current = screen.getByRole('button', { name: /Selected period, Aug 3–9/ })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    await user.hover(current)
    expect(screen.getByRole('tooltip')).toHaveTextContent('+$5.00')
    await user.unhover(current)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    await user.click(current)
    await user.unhover(current)
    expect(prior).toHaveAttribute('aria-pressed', 'true')
    expect(current).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('tooltip')).toHaveTextContent('+$5.00')

    await user.click(screen.getByRole('button', { name: /Selected period, Aug 10–16/ }))
    expect(prior).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByText('+$5.00')).not.toBeInTheDocument()
    expect(screen.getAllByText('Unavailable')).toHaveLength(2)

    await user.click(screen.getByRole('group', { name: 'Spend comparison' }))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    await user.click(current)
    expect(screen.getByRole('tooltip')).toHaveTextContent('+$5.00')
    await user.click(document.body)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    expect(current).toHaveAttribute('aria-pressed', 'false')
  })

  it('explains out-of-range selections and suppresses their prior comparison', async () => {
    const user = userEvent.setup()
    const current = { start: '2020-06-22', end: '2020-11-25', partial: true }
    const prior = { start: '2020-01-18', end: '2020-06-21', partial: false }
    const totals = {
      lines: 4,
      spend: '20.00',
      households: 2,
      baskets: 3,
      units: 2,
      avg_basket: '6.67',
    }
    const dashboard = vi.mocked(getDashboard)
    dashboard.mockResolvedValueOnce({
      ...emptyDashboard,
      options: { first_date: '2018-08-17', last_date: '2020-08-15', regions: [], departments: [] },
      summary: {
        ...emptyDashboard.summary,
        current: totals,
        current_period: current,
        prior_period: prior,
      },
      trend: {
        ...emptyDashboard.trend,
        grain: 'week',
        current_period: current,
        prior_period: prior,
        current: [{ start: '2020-08-10', end: '2020-08-16', index: 7, value: '20.00' }],
        prior: [{ start: '2020-06-13', end: '2020-06-19', index: 21, value: '10.00' }],
      },
    })
    render(
      <MemoryRouter initialEntries={['/command-center?start=2020-06-22&end=2020-11-25']}>
        <App />
      </MemoryRouter>,
    )

    expect(
      await screen.findByText(/This selection extends beyond the imported dates/),
    ).toBeVisible()
    expect(screen.queryByText('Prior period', { exact: true })).not.toBeInTheDocument()
    expect(
      screen.getByLabelText(/Selected period, Aug 10, 2020 – Aug 15, 2020 \(6 days\)/),
    ).toBeInTheDocument()
    await user.click(screen.getByText('Analysis period'))
    expect(screen.getByLabelText('End date')).toHaveAttribute('max', '2020-08-15')
    expect(screen.getByLabelText('End date')).toHaveValue('2020-08-15')
  })

  it('filters retail results, switches the trend metric, and opens evidence', async () => {
    const user = userEvent.setup()
    const current = { start: '2020-07-01', end: '2020-07-07', partial: false }
    const prior = { start: '2020-06-24', end: '2020-06-30', partial: false }
    const totals = {
      lines: 4,
      spend: '20.00',
      households: 2,
      baskets: 3,
      units: 2,
      avg_basket: '6.67',
    }
    const delta = { amount: '12.00', percent: '150.0' }
    const dashboard = vi.mocked(getDashboard)
    dashboard.mockClear()
    let finishDepartment = () => {}
    let finishTrend = () => {}
    const departmentLoaded = new Promise<void>((resolve) => {
      finishDepartment = resolve
    })
    const trendLoaded = new Promise<void>((resolve) => {
      finishTrend = resolve
    })
    const point = { index: 0, start: current.start, end: current.start, value: '2' }
    const getTrend = vi.mocked(getDashboardTrend)
    getTrend.mockImplementation(async ({ metric = 'spend' }) => {
      await trendLoaded
      return { ...emptyDashboard.trend, metric, current: [point] }
    })
    dashboard.mockImplementation(async ({ metric = 'spend', department }): Promise<Dashboard> => {
      if (department) await departmentLoaded
      return {
        ...emptyDashboard,
        options: {
          first_date: prior.start,
          last_date: current.end,
          regions: ['EAST', 'CENTRAL'],
          departments: ['FOOD'],
        },
        summary: {
          ...emptyDashboard.summary,
          current: totals,
          current_period: current,
          prior_period: prior,
          changes: { spend: delta },
          source_version: 1,
        },
        trend: {
          ...emptyDashboard.trend,
          metric,
          current: [point],
        },
        breakdown: {
          ...emptyDashboard.breakdown,
          dimension: department ? 'commodity' : 'department',
          rows: [
            {
              name: department ? 'PRODUCE' : 'FOOD',
              current: { ...totals, spend: department ? '17.00' : '19.56' },
              prior: null,
              change: department ? { amount: '-3', percent: '-15' } : null,
              share: department ? '85' : '97.8',
            },
            ...(department
              ? ['BAKERY', 'DAIRY', 'DELI', 'FROZEN FOOD', 'DRY GOODS', 'BEVERAGES'].map(
                  (name) => ({
                    name,
                    current: { ...totals, spend: '0.50' },
                    prior: null,
                    change: name === 'BAKERY' ? { amount: '0.25', percent: '100' } : null,
                    share: '2.5',
                  }),
                )
              : []),
            ...(!department
              ? [
                  {
                    name: 'PHARMA',
                    current: { ...totals, spend: '0.44' },
                    prior: null,
                    change: null,
                    share: '2.2',
                  },
                ]
              : []),
          ],
        },
        signals: {
          items: [
            {
              severity: 'info',
              type: 'growth',
              reason: department ? 'Net spend rose in BAKERY.' : 'Net spend rose in FOOD.',
              metric: 'spend',
              delta,
              comparison: prior,
              route: '/merchandise',
              route_filters: {
                start: current.start,
                end: current.end,
                region: 'EAST',
                department: 'FOOD',
                ...(department ? { commodity: 'BAKERY' } : {}),
                metric: 'spend',
              },
              evidence: {
                name: department ? 'BAKERY' : 'FOOD',
                current: '20.00',
                prior: '8.00',
                current_lines: 4,
                prior_lines: 3,
              },
              source_version: 1,
            },
            {
              severity: 'info',
              type: 'engagement',
              reason: 'Active households rose across the selection.',
              metric: 'households',
              delta: { amount: '1', percent: '100' },
              comparison: prior,
              route: '/customers',
              route_filters: { metric: 'households' },
              evidence: {
                name: 'Active households',
                current: '2',
                prior: '1',
                current_lines: 4,
                prior_lines: 3,
              },
              source_version: 1,
            },
            {
              severity: 'info',
              type: 'volume',
              reason: 'Net units rose across the selection.',
              metric: 'units',
              delta: { amount: '10', percent: '100' },
              comparison: prior,
              route: '/baskets',
              route_filters: { metric: 'units' },
              evidence: {
                name: 'Net units',
                current: '20',
                prior: '10',
                current_lines: 4,
                prior_lines: 3,
              },
              source_version: 1,
            },
          ],
        },
      }
    })
    try {
      render(
        <MemoryRouter>
          <App />
        </MemoryRouter>,
      )
      expect(await screen.findByRole('heading', { name: 'Department contribution' })).toBeVisible()
      expect(
        screen.getByText(
          'Net spend went from $8.00 in the prior period to $20.00 in the selected period.',
        ),
      ).toBeVisible()
      expect(screen.queryByRole('link', { name: /Active households/ })).not.toBeInTheDocument()
      const periodTrigger = screen.getByText('Analysis period')
      const periodPicker = periodTrigger.closest('details')
      await user.click(periodTrigger)
      expect(periodPicker).toHaveAttribute('open')
      await user.click(screen.getByLabelText('Start date'))
      expect(periodPicker).toHaveAttribute('open')
      await user.click(screen.getByRole('heading', { name: 'Command Center' }))
      expect(periodPicker).not.toHaveAttribute('open')
      await user.click(periodTrigger)
      await user.selectOptions(screen.getByLabelText('Region'), 'EAST')
      await user.click(screen.getByRole('button', { name: 'Apply filters' }))
      expect(dashboard).toHaveBeenLastCalledWith(
        expect.objectContaining({ region: 'EAST', start: current.start, end: current.end }),
        expect.any(AbortSignal),
      )
      const selector = await screen.findByLabelText('Trend metric')
      const contribution = screen.getByRole('heading', { name: 'Department contribution' })
      const dashboardRequests = dashboard.mock.calls.length
      await user.selectOptions(selector, 'units')
      expect(screen.getByText('Updating trend…')).toBeVisible()
      expect(contribution).toBeVisible()
      expect(selector).toHaveFocus()
      expect(dashboard).toHaveBeenCalledTimes(dashboardRequests)
      expect(getTrend).toHaveBeenLastCalledWith(
        expect.objectContaining({
          region: 'EAST',
          start: current.start,
          end: current.end,
          metric: 'units',
        }),
        expect.any(AbortSignal),
      )
      finishTrend()
      expect(await screen.findByRole('group', { name: 'Net units by day' })).toBeVisible()

      expect(screen.queryByRole('link', { name: /^FOOD$/ })).not.toBeInTheDocument()
      expect(screen.getByLabelText('FOOD 97.8%')).toBeVisible()
      expect(screen.getByLabelText('PHARMA 2.2%')).toBeVisible()
      const department = screen.getByRole('button', { name: 'PHARMA' })
      await user.click(department)
      expect(department).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('figure', { name: 'Share of net spend' })).toHaveTextContent(
        '2.2%PHARMA',
      )
      expect(contribution).toBeVisible()
      expect(dashboard).toHaveBeenCalledTimes(dashboardRequests)
      await user.click(screen.getByText('Analysis period'))
      await user.selectOptions(screen.getByLabelText('Department'), 'FOOD')
      await user.click(screen.getByRole('button', { name: 'Apply filters' }))
      expect(screen.getByText('Updating retail performance…')).toBeVisible()
      expect(screen.getByText('Applying filters…')).toBeVisible()
      expect(contribution).toBeVisible()
      finishDepartment()
      expect(await screen.findByRole('heading', { name: 'Commodity contribution' })).toBeVisible()
      expect(screen.getByText('PRODUCE')).toBeVisible()
      expect(screen.getByText('EAST · FOOD')).toBeVisible()
      expect(screen.getByRole('heading', { name: 'Which commodity led net spend' })).toBeVisible()
      const commodityTable = within(
        screen.getByRole('region', { name: 'Commodity contribution rows' }),
      )
      const spend = commodityTable.getByRole('button', { name: 'Sort by Net spend' })
      const change = commodityTable.getByRole('button', { name: 'Sort by Change' })
      const firstCommodity = () => commodityTable.getAllByRole('rowheader')[0]
      expect(firstCommodity()).toHaveTextContent('PRODUCE')
      await user.click(spend)
      expect(firstCommodity()).toHaveTextContent('BAKERY')
      expect(spend.closest('th')).toHaveAttribute('aria-sort', 'ascending')
      await user.click(change)
      expect(firstCommodity()).toHaveTextContent('BAKERY')
      expect(change.closest('th')).toHaveAttribute('aria-sort', 'descending')
      await user.click(change)
      expect(firstCommodity()).toHaveTextContent('PRODUCE')
      expect(change.closest('th')).toHaveAttribute('aria-sort', 'ascending')
      await user.click(spend)
      expect(firstCommodity()).toHaveTextContent('PRODUCE')
      expect(spend.closest('th')).toHaveAttribute('aria-sort', 'descending')
      const commodity = screen.getByRole('button', { name: 'DRY GOODS' })
      await user.click(commodity)
      expect(commodity).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('figure', { name: 'Share of net spend' })).toHaveTextContent(
        '2.5%DRY GOODS',
      )
      await user.click(commodity)
      expect(commodity).toHaveAttribute('aria-pressed', 'false')
      expect(screen.getByLabelText('Trend metric')).toHaveValue('units')
      expect(dashboard).toHaveBeenLastCalledWith(
        expect.objectContaining({ region: 'EAST', department: 'FOOD' }),
        expect.any(AbortSignal),
      )
      expect(
        screen.queryByRole('link', { name: 'Explore merchandise for FOOD' }),
      ).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Explore baskets for Net units' })).toBeVisible()
      expect(screen.getByRole('link', { name: 'Explore merchandise for BAKERY' })).toHaveAttribute(
        'href',
        expect.stringContaining('department=FOOD&commodity=BAKERY'),
      )

      await user.click(screen.getByText('Analysis period'))
      await user.selectOptions(screen.getByLabelText('Department'), '')
      await user.click(screen.getByRole('button', { name: 'Apply filters' }))
      expect(await screen.findByRole('heading', { name: 'Department contribution' })).toBeVisible()
      expect(screen.getByLabelText('Trend metric')).toHaveValue('units')
      expect(dashboard).toHaveBeenLastCalledWith(
        expect.objectContaining({ region: 'EAST', department: undefined }),
        expect.any(AbortSignal),
      )
      const merchandise = screen.getByRole('link', { name: 'Explore merchandise for FOOD' })
      expect(merchandise).toHaveAttribute(
        'href',
        expect.stringMatching(/^\/merchandise\?.*department=FOOD/),
      )
      expect(screen.getByRole('link', { name: 'Explore baskets for Net units' })).toHaveAttribute(
        'href',
        '/baskets?metric=units',
      )
      await user.click(merchandise)
      expect(await screen.findByRole('heading', { name: 'Merchandise Intelligence' })).toBeVisible()
    } finally {
      dashboard.mockResolvedValue(emptyDashboard)
    }
  })
})

describe('data operations', () => {
  it('shows the inventory to an analyst without upload or history controls', async () => {
    render(
      <MemoryRouter initialEntries={['/data']}>
        <App />
      </MemoryRouter>,
    )
    const inventory = screen.getByRole('region', { name: 'Stored dataset records' })
    expect(inventory).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('Loading stored datasets…')
    expect(await screen.findByText('No records have been imported yet.')).toBeVisible()
    expect(inventory).toHaveAttribute('aria-busy', 'false')
    expect(screen.queryByRole('button', { name: 'Import files' })).not.toBeInTheDocument()
    expect(screen.queryByText('Import history')).not.toBeInTheDocument()
  })

  it('imports dependencies first and keeps a file with errors available for retry', async () => {
    const user = userEvent.setup()
    const upload = vi.mocked(uploadCsv)
    const inventory = vi.mocked(getDatasets)
    const history = vi.mocked(getImportHistory)
    inventory.mockClear()
    history.mockClear()
    upload.mockImplementation(
      async (dataset, file) =>
        ({
          import_id: dataset,
          dataset,
          filename: file.name,
          status: dataset === 'transactions' ? 'completed_with_errors' : 'completed',
          finished_at: '2026-11-17T21:00:00Z',
          processed: 1,
          inserted: dataset === 'transactions' ? 0 : 1,
          duplicates_skipped: 0,
          conflicts: 0,
          rejected: dataset === 'transactions' ? 1 : 0,
          errors:
            dataset === 'transactions'
              ? [{ row_number: 2, reason: 'Product ID is missing from stored products.' }]
              : [],
        }) satisfies ImportResult,
    )
    render(
      <MemoryRouter initialEntries={['/data']}>
        <App />
      </MemoryRouter>,
      true,
    )
    expect(screen.getByRole('heading', { name: 'Import history' })).toBeVisible()
    expect(await screen.findByText('No imports yet.')).toBeVisible()
    expect(history).toHaveBeenCalledTimes(1)
    await user.upload(
      screen.getByLabelText('Choose Transactions CSV'),
      new File(['line'], 'lines.csv'),
    )
    await user.upload(
      screen.getByLabelText('Choose Products CSV'),
      new File(['item'], 'products.csv'),
    )
    await user.upload(
      screen.getByLabelText('Choose Households CSV'),
      new File(['household'], 'households.csv'),
    )
    await user.click(screen.getByRole('button', { name: 'Import files' }))

    expect(await screen.findByText('Completed with errors')).toBeVisible()
    expect(upload.mock.calls.map(([dataset]) => dataset)).toEqual([
      'households',
      'products',
      'transactions',
    ])
    expect(inventory).toHaveBeenCalledTimes(2)
    await user.click(screen.getByText('Row errors'))
    expect(screen.getByText('Row 2 · Product ID is missing from stored products.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Import files' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Remove Transactions file' }))
    expect(screen.getByRole('button', { name: 'Import files' })).toBeDisabled()
    expect(history).toHaveBeenCalledTimes(2)
  })
})
