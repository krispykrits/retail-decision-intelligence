import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getChooserSummary,
  getHousehold,
  getHouseholdChoices,
  getHouseholdSummary,
  getHouseholdTrends,
  getPurchaseRows,
  getPurchaseSummary,
  type HouseholdProfile,
  type HouseholdSummary,
} from '../api/households'
import { SessionContext } from '../auth/session'
import { App } from '../app/App'

vi.mock('../api/households', () => ({
  getHousehold: vi.fn(),
  getHouseholdSummary: vi.fn(),
  getHouseholdTrends: vi.fn(),
  getHouseholdChoices: vi.fn(),
  getChooserSummary: vi.fn(),
  getPurchaseRows: vi.fn(),
  getPurchaseSummary: vi.fn(),
}))

const counts = {
  result_count: 2,
  basket_count: 1,
  net_spend: '-1.2500',
  net_units: -1,
  first_purchase_date: '2018-08-25',
  last_purchase_date: '2018-08-31',
}
const profile: HouseholdProfile = {
  household_id: '0010',
  loyalty_flag: 'Y',
  age_range: '45-54',
  income_range: 'Unknown',
  marital_status: 'Unknown',
  homeowner: 'Unknown',
  household_composition: 'Unknown',
  household_size: 'Unknown',
  children: 'Unknown',
  counts,
}
const summary: HouseholdSummary = {
  household_id: '0010',
  counts,
  recency_days: 0,
  baskets_per_week: '1',
  evidence: {
    filters: {},
    windows: [{ start: '2018-08-25', end: '2018-08-31' }],
    observation_days: 7,
    as_of: '2018-08-31',
    source_first_date: '2018-08-25',
    source_last_date: '2018-08-31',
    source_versions: { households: 1, transactions: 1, products: 1 },
    source_tables: ['households', 'transactions', 'products'],
    definitions: { frequency: 'Baskets divided by selected days, multiplied by seven.' },
  },
}

function HistoryButtons() {
  const navigate = useNavigate()
  return (
    <>
      <button onClick={() => navigate(-1)}>Browser back</button>
      <button onClick={() => navigate(1)}>Browser forward</button>
    </>
  )
}
function show(path = '/households/0010/profile?region=EAST&start=2018-08-01&end=2018-12-31') {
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
        <HistoryButtons />
        <App />
      </MemoryRouter>
    </SessionContext.Provider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getHousehold).mockImplementation(async (id) => ({
    profile: { ...profile, household_id: id },
  }))
  vi.mocked(getHouseholdSummary).mockResolvedValue(summary)
  vi.mocked(getHouseholdTrends).mockResolvedValue({
    household_id: '0010',
    grain: 'month',
    evidence: summary.evidence,
    buckets: [{ start: '2018-08-25', end: '2018-08-31', observation_days: 7, counts }],
  })
  vi.mocked(getChooserSummary).mockResolvedValue({
    result_count: 7,
    with_purchases: 6,
    without_purchases: 1,
    options: { age_range: ['Unknown'], income_range: ['Unknown'], household_size: ['Unknown'] },
  })
  vi.mocked(getHouseholdChoices).mockResolvedValue({
    choices: {
      rows: [
        {
          household_id: '0020',
          loyalty_flag: 'N',
          last_purchase: null,
          basket_count: 0,
          net_spend: '0',
        },
      ],
    },
  })
  vi.mocked(getPurchaseSummary).mockResolvedValue({ household_id: '0010', counts })
  vi.mocked(getPurchaseRows).mockResolvedValue({ household_id: '0010', rows: [] })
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
})

describe('Household Profile & Summary', () => {
  it('opens Profile & Summary by default and keeps Purchase History accessible', async () => {
    const user = userEvent.setup()
    show('/households?region=EAST')
    expect(await screen.findByRole('region', { name: 'Household profile' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Profile & Summary' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(getPurchaseRows).not.toHaveBeenCalled()
    const purchases = screen.getByRole('link', { name: 'Purchase History' })
    expect(purchases).toHaveAttribute('href', '/households/10/purchases?region=EAST')
    await user.click(purchases)
    expect(await screen.findByRole('heading', { name: 'Purchase records' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Purchase History' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('shows imported demographics, signed activity and scoped history links', async () => {
    const user = userEvent.setup()
    show()
    expect(await screen.findByRole('heading', { name: 'Household 0010' })).toBeVisible()
    const demographics = screen.getByLabelText('Household profile')
    expect(within(demographics).getByText('45-54')).toBeVisible()
    expect(within(demographics).getAllByText('Unknown')).toHaveLength(6)
    const measured = await screen.findByLabelText('Observed shopping summary')
    const metrics = screen.getByLabelText('Household shopping metrics')
    expect(within(metrics).getAllByText('-$1.25')).toHaveLength(2)
    expect(within(measured).getByText('-1')).toBeVisible()
    expect(within(measured).getByText('1.00')).toBeVisible()
    expect(await screen.findByRole('group', { name: 'Monthly household net spend' })).toBeVisible()
    expect(getHouseholdSummary).toHaveBeenLastCalledWith(
      '0010',
      expect.objectContaining({ start: '2018-08-01', end: '2018-12-31', region: 'EAST' }),
      expect.any(AbortSignal),
    )
    expect(screen.getByRole('link', { name: 'View purchase history' })).toHaveAttribute(
      'href',
      '/households/0010/purchases?start=2018-08-01&end=2018-12-31&region=EAST',
    )
    await user.click(screen.getByText('View monthly breakdown'))
    expect(screen.getByRole('link', { name: 'View records for 2018-08' })).toHaveAttribute(
      'href',
      '/households/0010/purchases?start=2018-08-25&end=2018-08-31&region=EAST',
    )
    await user.click(screen.getByText('About these totals'))
    expect(screen.getByText(/The totals cover 7 selected calendar days/)).toBeVisible()
    await user.click(screen.getByRole('link', { name: 'Purchase History' }))
    expect(await screen.findByRole('heading', { name: 'Purchase records' })).toBeVisible()
    expect(getPurchaseSummary).toHaveBeenLastCalledWith(
      '0010',
      expect.objectContaining({ start: '2018-08-01', end: '2018-12-31', region: 'EAST' }),
      expect.any(AbortSignal),
    )
    await user.click(screen.getByRole('link', { name: 'Profile & Summary' }))
    expect(await screen.findByLabelText('Observed shopping summary')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Profile & Summary' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('uses the shared chooser, cancels safely, and only requests rows for sorting and paging', async () => {
    const user = userEvent.setup()
    show()
    await screen.findByLabelText('Observed shopping summary')
    await user.click(screen.getByRole('button', { name: 'Change household' }))
    let drawer = within(await screen.findByRole('dialog'))
    await user.click(await drawer.findByRole('radio', { name: '0020' }))
    await user.click(drawer.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('heading', { name: 'Household 0010' })).toBeVisible()
    expect(getHouseholdSummary).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Change household' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent(dialog, new Event('cancel', { bubbles: false, cancelable: true }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Change household' }))
    drawer = within(await screen.findByRole('dialog'))
    await drawer.findByText('6 households with purchases')
    const summaryCalls = vi.mocked(getChooserSummary).mock.calls.length
    await user.click(drawer.getByRole('button', { name: 'Household ID' }))
    await drawer.findByRole('radio', { name: '0020' })
    await user.click(drawer.getByRole('button', { name: 'Next' }))
    expect(getChooserSummary).toHaveBeenCalledTimes(summaryCalls)
    expect(getHouseholdChoices).toHaveBeenLastCalledWith(
      expect.objectContaining({
        page: 2,
        direction: 'desc',
        region: 'EAST',
        start: '2018-08-01',
        end: '2018-12-31',
      }),
      expect.any(AbortSignal),
    )
    await user.selectOptions(drawer.getByLabelText('Activity'), 'without_purchases')
    await user.click(drawer.getByRole('button', { name: 'Apply filters' }))
    expect(getHouseholdChoices).toHaveBeenLastCalledWith(
      expect.objectContaining({ activity: 'without_purchases', page: 1 }),
      expect.any(AbortSignal),
    )
    await user.click(await drawer.findByRole('radio', { name: '0020' }))
    await user.click(drawer.getByRole('button', { name: 'Open household' }))
    expect(await screen.findByRole('heading', { name: 'Household 0020' })).toBeVisible()
    expect(getHouseholdSummary).toHaveBeenLastCalledWith(
      '0020',
      expect.objectContaining({ region: 'EAST', start: '2018-08-01', end: '2018-12-31' }),
      expect.any(AbortSignal),
    )
  })

  it('applies date presets and custom ranges, clears filters, and restores browser history', async () => {
    const user = userEvent.setup()
    show('/households/0010/profile')
    await screen.findByLabelText('Observed shopping summary')
    const initial = vi.mocked(getHouseholdSummary).mock.calls.length
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))
    expect(getHouseholdSummary).toHaveBeenCalledTimes(initial)
    await user.selectOptions(screen.getByLabelText('Date selection'), 'preset')
    await user.selectOptions(screen.getByLabelText('Region'), 'CENTRAL')
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))
    await screen.findByLabelText('Observed shopping summary')
    expect(getHouseholdSummary).toHaveBeenLastCalledWith(
      '0010',
      expect.objectContaining({ preset: 'aug_dec_last_seven_days', year: 2018, region: 'CENTRAL' }),
      expect.any(AbortSignal),
    )
    await user.selectOptions(screen.getByLabelText('Date selection'), 'custom')
    await user.type(screen.getByLabelText('Start date'), '2018-09-01')
    await user.type(screen.getByLabelText('End date'), '2018-08-01')
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Start date must be on or before')
    await user.clear(screen.getByLabelText('End date'))
    await user.type(screen.getByLabelText('End date'), '2018-09-30')
    await user.click(screen.getByRole('button', { name: 'Apply filters' }))
    await screen.findByLabelText('Observed shopping summary')
    expect(getHouseholdTrends).toHaveBeenLastCalledWith(
      '0010',
      expect.objectContaining({
        start: '2018-09-01',
        end: '2018-09-30',
        preset: undefined,
        region: 'CENTRAL',
      }),
      expect.any(AbortSignal),
    )
    await user.click(screen.getByRole('button', { name: 'Browser back' }))
    expect(await screen.findByLabelText('Preset year')).toHaveValue(2018)
    await user.click(screen.getByRole('button', { name: 'Browser forward' }))
    expect(await screen.findByLabelText('Start date')).toHaveValue('2018-09-01')
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    await screen.findByLabelText('Observed shopping summary')
    expect(screen.getByLabelText('Region')).toHaveValue('')
    expect(getHouseholdSummary).toHaveBeenLastCalledWith(
      '0010',
      expect.objectContaining({ start: undefined, end: undefined, region: undefined }),
      expect.any(AbortSignal),
    )
  })

  it('keeps demographics available for no purchases and displays unavailable recency', async () => {
    const empty = {
      ...counts,
      result_count: 0,
      net_spend: '0',
      net_units: 0,
      basket_count: 0,
      first_purchase_date: null,
      last_purchase_date: null,
    }
    vi.mocked(getHouseholdSummary).mockResolvedValue({
      ...summary,
      counts: empty,
      recency_days: null,
      baskets_per_week: '0',
    })
    show()
    expect(await screen.findByText('No purchase records match these filters.')).toBeVisible()
    expect(within(screen.getByLabelText('Household profile')).getByText('45-54')).toBeVisible()
    const activity = screen.getByLabelText('Observed shopping summary')
    const metrics = screen.getByLabelText('Household shopping metrics')
    expect(within(metrics).getAllByText('—')).toHaveLength(2)
    expect(within(activity).getByText('0.00')).toBeVisible()
  })

  it('offers retry for failed activity requests and rejects mixed source revisions', async () => {
    const user = userEvent.setup()
    vi.mocked(getHouseholdTrends).mockResolvedValueOnce({
      household_id: '0010',
      grain: 'month',
      buckets: [],
      evidence: {
        ...summary.evidence,
        source_versions: { households: 1, transactions: 2, products: 1 },
      },
    })
    show()
    expect(await screen.findByRole('alert')).toHaveTextContent('source data changed')
    expect(screen.queryByLabelText('Observed shopping summary')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Retry activity' }))
    expect(await screen.findByLabelText('Observed shopping summary')).toBeVisible()
  })

  it('shows household lookup errors without displaying demographics or activity', async () => {
    vi.mocked(getHousehold).mockResolvedValue({ message: 'Household not found. Try another ID.' })
    show()
    expect(await screen.findByRole('alert')).toHaveTextContent('Household not found')
    expect(screen.queryByLabelText('Household profile')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Observed shopping summary')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change household' })).toBeVisible()
  })
})
