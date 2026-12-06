import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getExternalCommodities,
  getExternalImpact,
  refreshExternalCalendar,
  type ExternalImpact,
} from '../api/externalFactors'
import { externalFactorsPath } from '../app/workspaces'
import { SessionContext } from '../auth/session'
import { ExternalFactorsPage } from '../features/external-factors/ExternalFactorsPage'

vi.mock('../api/externalFactors', () => ({
  getExternalCommodities: vi.fn(),
  getExternalImpact: vi.fn(),
  refreshExternalCalendar: vi.fn(),
}))

const source: ExternalImpact['source'] = {
  name: 'U.S. Office of Personnel Management federal holiday calendar',
  source_url: 'https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/',
  download_url: 'https://example.com/holidays.ics',
  format: 'iCalendar 2.0',
  license: 'Public domain',
  version: 'verified',
  retrieved_at: '2026-12-04T16:00:00Z',
  attempted_at: '2026-12-04T16:00:00Z',
  covered_years: [2018, 2019, 2020],
  status: 'available',
}
const comparison = {
  observed_daily_average: '90',
  baseline_daily_average: '50',
  difference: '40',
  percent_difference: '80',
}
const data: ExternalImpact = {
  status: 'available',
  source,
  from_date: '2019-11-01',
  to_date: '2019-12-20',
  uncovered_years: [],
  matched_holidays: 1,
  comparison,
  comparisons: [
    {
      holiday: { date: '2019-11-28', name: 'Thanksgiving Day' },
      comparison,
      matched_days: [
        {
          date: '2019-11-28',
          observed: '90',
          baseline: '50',
          comparison_dates: ['2019-11-14', '2019-12-12'],
        },
      ],
    },
  ],
  daily: [{ date: '2019-11-28', holiday: 'Thanksgiving Day', value: '90' }],
  caveats: [],
}
const unavailable: ExternalImpact = {
  ...data,
  status: 'unavailable',
  source: {
    ...source,
    version: null,
    retrieved_at: null,
    covered_years: [],
    status: 'unavailable',
  },
  comparison: null,
  comparisons: [],
  matched_holidays: 0,
}

function show(role: 'Analyst' | 'Administrator' = 'Analyst') {
  return render(
    <SessionContext.Provider
      value={{
        account: { id: 'viewer', email: 'viewer@example.com', display_name: role, roles: [role] },
        status: 'ready',
        refresh: vi.fn(),
        logout: vi.fn(),
      }}
    >
      <MemoryRouter initialEntries={[externalFactorsPath]}>
        <ExternalFactorsPage />
      </MemoryRouter>
    </SessionContext.Provider>,
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getExternalImpact).mockResolvedValue(data)
  vi.mocked(getExternalCommodities).mockResolvedValue(['CLEANING', 'PRODUCE'])
})

describe('Customer Intelligence External Factors', () => {
  it('shows dated source evidence, recorded demand, and reproducible matched weekdays', async () => {
    const user = userEvent.setup()
    show()
    expect(
      await screen.findByRole('group', { name: 'Net units sold around Thanksgiving Day' }),
    ).toBeVisible()
    expect(screen.getByRole('link', { name: 'External Factors' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('link', { name: source.name })).toHaveAttribute(
      'href',
      source.source_url,
    )
    expect(screen.getByText('Retrieved Dec 4, 2026')).toBeVisible()
    const results = screen.getByRole('region', { name: 'Holiday vs. non-holiday comparison' })
    expect(within(results).getByText('+80%', { selector: 'dd' })).toBeVisible()
    await user.click(screen.getByText('View matched dates'))
    expect(screen.getByText('Nov 14, 2019 · Dec 12, 2019')).toBeVisible()
  })

  it('applies scope and updates the forecast link independently of commodity options', async () => {
    const user = userEvent.setup()
    show()
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Commodity' }),
      await screen.findByRole('option', { name: 'PRODUCE' }),
    )
    await user.selectOptions(screen.getByRole('combobox', { name: 'Store region' }), 'CENTRAL')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Measure' }), 'spend')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Holiday window' }), '0')
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))
    expect(getExternalImpact).toHaveBeenLastCalledWith(
      expect.objectContaining({
        commodity: 'PRODUCE',
        region: 'CENTRAL',
        metric: 'spend',
        window: 0,
      }),
      expect.any(AbortSignal),
    )
    expect(getExternalCommodities).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('link', { name: 'Explore demand forecasts' })).toHaveAttribute(
      'href',
      '/forecast?commodity=PRODUCE&region=CENTRAL',
    )
    expect(
      await screen.findByRole('group', { name: 'Net spend around Thanksgiving Day' }),
    ).toBeVisible()
  })

  it('withholds comparisons and import controls from analysts without a verified calendar', async () => {
    vi.mocked(getExternalImpact).mockResolvedValue(unavailable)
    show()
    expect(
      await screen.findByText(
        'Comparisons will appear when an administrator imports the holiday calendar.',
      ),
    ).toBeVisible()
    expect(screen.queryByRole('group', { name: /Thanksgiving/ })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Import holiday calendar' }),
    ).not.toBeInTheDocument()
  })

  it('reloads the analysis after an administrator imports the holiday calendar', async () => {
    const user = userEvent.setup()
    vi.mocked(getExternalImpact).mockResolvedValueOnce(unavailable)
    vi.mocked(refreshExternalCalendar).mockResolvedValue(undefined)
    show('Administrator')
    await user.click(await screen.findByRole('button', { name: 'Import holiday calendar' }))
    expect(refreshExternalCalendar).toHaveBeenCalledOnce()
    expect(
      await screen.findByRole('group', { name: 'Net units sold around Thanksgiving Day' }),
    ).toBeVisible()
  })
})
