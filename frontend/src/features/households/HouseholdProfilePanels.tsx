import type { ReactNode } from 'react'
import type { HouseholdProfile, HouseholdSummary, HouseholdTrends } from '../../api/households'
import { DataTable } from '../../components/DataTable'
import { InfoTooltip } from '../../components/InfoTooltip'
import { MetricSkeleton } from '../../components/MetricSkeleton'
import { Panel, PanelHeading } from '../../components/Panel'
import { Skeleton } from '../../components/Skeleton'
import { TrendChart } from '../../components/TrendChart'
import { Icon, type IconName } from '../../components/WorkspaceIcon'
import { dateLabel, moneyLabel, numberLabel } from '../../lib/format'

const profileFields = {
  age_range: 'Age range',
  marital_status: 'Marital status',
  income_range: 'Income range',
  household_size: 'Household size',
  household_composition: 'Household composition',
  homeowner: 'Home ownership',
  children: 'Children',
} as const

const monthlyColumns = {
  dates: 'Selected dates',
  spend: 'Net spend',
  units: 'Net units',
  baskets: 'Baskets',
  history: 'Purchase history',
}

type Month = HouseholdTrends['buckets'][number]

export function ProfileDetails({ profile }: { profile?: HouseholdProfile }) {
  const loyalty = { Y: 'Yes', N: 'No', Unknown: 'Unknown' }
  const entries = Object.entries(profileFields).map(([field, label]) => [
    label,
    profile?.[field as keyof typeof profileFields],
  ])
  entries.push(['Loyalty member', profile && loyalty[profile.loyalty_flag]])

  return (
    <Panel aria-labelledby="household-profile-details" aria-busy={!profile}>
      <PanelHeading
        id="household-profile-details"
        title="Household profile"
        icon="/customers"
        className="relative"
      >
        These details come from the household record. Unknown means a value was missing.
      </PanelHeading>
      <dl className="mt-3 divide-y divide-line text-sm">
        {entries.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 py-2">
            <dt className="text-muted">{label}</dt>
            <dd className="min-w-0 text-right font-semibold wrap-anywhere">
              {profile ? value || 'Unknown' : <Skeleton className="ml-auto h-4 w-16 max-w-full" />}
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  )
}

export function ShoppingMetrics({ summary, busy }: { summary?: HouseholdSummary; busy: boolean }) {
  const counts = summary?.counts
  const recency = summary?.recency_days
  const metrics: {
    title: string
    icon: IconName
    help: string
    value?: string
    detail?: string
  }[] = [
    {
      title: 'Net spend',
      icon: 'wallet',
      help: 'The amount spent after returns and adjustments.',
      value: counts && moneyLabel(counts.net_spend),
    },
    {
      title: 'Shopping baskets',
      icon: '/baskets',
      help: 'Each basket counts once, even when it has several items.',
      value: counts && numberLabel(counts.basket_count),
    },
    {
      title: 'Average basket spend',
      icon: 'calculator',
      help: 'Net spend divided by the number of baskets.',
      value: counts?.basket_count
        ? moneyLabel(Number(counts.net_spend) / counts.basket_count)
        : undefined,
    },
    {
      title: 'Last recorded activity',
      icon: 'calendar',
      help: 'The most recent transaction in the selected period, including any returns.',
      value: counts?.last_purchase_date ? dateLabel(counts.last_purchase_date) : undefined,
      detail: recency == null ? undefined : `${numberLabel(recency)} days before period end`,
    },
  ]
  return (
    <section
      aria-label="Household shopping metrics"
      aria-busy={busy}
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
    >
      {metrics.map(({ title, icon, help, value, detail }) => (
        <Panel key={title} className="flex items-start gap-3">
          {busy ? (
            <MetricSkeleton />
          ) : (
            <>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-brand">
                <Icon name={icon} className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="relative flex items-center gap-1.5">
                  <h2 className="text-sm font-semibold">{title}</h2>
                  <InfoTooltip label={title}>{help}</InfoTooltip>
                </div>
                <p className="mt-1 text-xl leading-tight font-semibold tabular-nums 2xl:text-2xl">
                  {value ?? '—'}
                </p>
                {detail && <p className="mt-1 text-xs text-muted">{detail}</p>}
              </div>
            </>
          )}
        </Panel>
      ))}
    </section>
  )
}

export function ShoppingTrend({
  buckets,
  historyLink,
}: {
  buckets?: Month[]
  historyLink: (month: Month) => ReactNode
}) {
  return (
    <Panel aria-labelledby="household-spending-trend" aria-busy={!buckets}>
      <PanelHeading
        id="household-spending-trend"
        title="Spending over time"
        icon="/forecast"
        className="relative"
      >
        Monthly spending after returns. Each month includes only the dates you selected.
      </PanelHeading>
      {buckets === undefined ? (
        <Skeleton className="mt-4 h-52 w-full" />
      ) : buckets.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No recorded dates match these filters.</p>
      ) : (
        <>
          <div className="mt-3">
            <TrendChart
              label="Monthly household net spend"
              format={moneyLabel}
              ticks={buckets.map((bucket, index) => ({ index, label: dateLabel(bucket.start) }))}
              series={[
                {
                  id: 'current',
                  label: 'Net spend',
                  points: buckets.map((bucket, index) => ({
                    index,
                    value: Number(bucket.counts.net_spend),
                    label: `${dateLabel(bucket.start)} – ${dateLabel(bucket.end)}`,
                  })),
                },
              ]}
            />
          </div>
          <details className="mt-3 border-t border-line pt-3">
            <summary className="cursor-pointer text-sm font-semibold text-link">
              View monthly breakdown
            </summary>
            <DataTable
              className="whitespace-nowrap"
              columns={monthlyColumns}
              viewportClassName="mt-3 max-h-72"
              viewportLabel="Monthly household records"
            >
              {buckets.map((month) => (
                <tr key={month.start} className="even:bg-canvas/70">
                  <th scope="row" className="font-medium">
                    {dateLabel(month.start)} – {dateLabel(month.end)}
                  </th>
                  <td className="tabular-nums">{moneyLabel(month.counts.net_spend)}</td>
                  <td className="tabular-nums">{numberLabel(month.counts.net_units)}</td>
                  <td className="tabular-nums">{numberLabel(month.counts.basket_count)}</td>
                  <td>{historyLink(month)}</td>
                </tr>
              ))}
            </DataTable>
          </details>
        </>
      )}
    </Panel>
  )
}

export function ShoppingSummary({
  summary,
  children,
}: {
  summary: HouseholdSummary
  children: ReactNode
}) {
  const { counts, evidence } = summary
  const frequency = summary.baskets_per_week
  return (
    <Panel aria-labelledby="household-shopping-summary">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PanelHeading
          id="household-shopping-summary"
          title="Observed shopping summary"
          icon="/baskets"
          className="relative"
        >
          A breakdown of this household’s recorded activity for the selected dates and region.
        </PanelHeading>
        {children}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          ['Net units', numberLabel(counts.net_units)],
          ['Baskets per week', frequency == null ? 'Unavailable' : Number(frequency).toFixed(2)],
          ['Purchase lines', numberLabel(counts.result_count)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-line bg-canvas p-3">
            <dt className="text-xs font-semibold text-muted">{label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {!counts.result_count && (
        <p className="mt-3 text-sm text-muted">No purchase records match these filters.</p>
      )}
      {evidence.observation_days > 0 && (
        <details className="mt-3 border-t border-line pt-3">
          <summary className="cursor-pointer text-sm font-semibold text-link">
            About these totals
          </summary>
          <p className="mt-2 text-sm text-muted">
            The totals cover {numberLabel(evidence.observation_days)} selected calendar days.
            Baskets per week uses the full selection, including days with no purchases.
          </p>
          {evidence.windows.length > 1 && (
            <ul className="mt-2 space-y-1 text-sm text-muted">
              {evidence.windows.map(({ start, end }) => (
                <li key={start}>
                  {dateLabel(start)} – {dateLabel(end)}
                </li>
              ))}
            </ul>
          )}
        </details>
      )}
    </Panel>
  )
}
