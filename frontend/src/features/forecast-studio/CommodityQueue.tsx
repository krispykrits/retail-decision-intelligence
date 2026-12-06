import { useState } from 'react'
import type { CommodityDemand } from '../../api/forecastOutlook'
import { DataTable } from '../../components/DataTable'
import { Panel, PanelHeading } from '../../components/Panel'
import { Skeleton } from '../../components/Skeleton'
import { dateLabel, numberLabel } from '../../lib/format'

const pageSize = 5
const field = 'min-w-0 rounded-lg border border-field-line px-2 py-2 text-sm'
const pageButton =
  'rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-link disabled:opacity-40'

export function CommodityQueue({
  data,
  failed,
  retry,
  commodity,
  choose,
}: {
  data?: CommodityDemand
  failed?: boolean
  retry: () => void
  commodity?: string | null
  choose: (commodity: string) => void
}) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [order, setOrder] = useState('units')
  const rows = (data?.items ?? []).filter(({ commodity }) =>
    commodity.toLowerCase().includes(query.trim().toLowerCase()),
  )
  if (order === 'name') rows.sort((a, b) => a.commodity.localeCompare(b.commodity))
  const last = Math.max(0, Math.ceil(rows.length / pageSize) - 1)
  const active = Math.min(page, last)

  return (
    <Panel aria-labelledby="commodity-queue">
      <PanelHeading
        id="commodity-queue"
        title="Commodity queue"
        icon="checklist"
        className="relative"
      >
        Net units from the latest eight complete weeks in the selected region.
      </PanelHeading>
      {failed ? (
        <div className="mt-3 space-y-2 text-sm">
          <p role="alert" className="text-error">
            Commodity demand couldn’t be loaded.
          </p>
          <button type="button" onClick={retry} className="font-semibold text-link hover:underline">
            Retry queue
          </button>
        </div>
      ) : !data ? (
        <Skeleton className="mt-4 h-52 w-full" />
      ) : (
        <>
          <p className="mt-2 text-sm text-muted">Observed net units · Latest complete weeks</p>
          {data.items.length > 0 && (
            <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <input
                type="search"
                aria-label="Search commodity queue"
                placeholder="Find a commodity"
                className={field}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setPage(0)
                }}
              />
              <select
                aria-label="Sort commodity queue"
                className={field}
                value={order}
                onChange={(event) => {
                  setOrder(event.target.value)
                  setPage(0)
                }}
              >
                <option value="units">Net units ↓</option>
                <option value="name">Name A–Z</option>
              </select>
            </div>
          )}
          {rows.length ? (
            <>
              <DataTable
                columns={{ commodity: 'Commodity', units: 'Net units' }}
                viewportClassName="mt-3"
              >
                {rows.slice(active * pageSize, (active + 1) * pageSize).map((row) => (
                  <tr
                    key={row.commodity}
                    className={row.commodity === commodity ? 'bg-nav-selected' : ''}
                  >
                    <th scope="row">
                      <button
                        type="button"
                        className="text-left text-sm font-semibold text-link hover:underline"
                        aria-pressed={row.commodity === commodity}
                        onClick={() => choose(row.commodity)}
                      >
                        {row.commodity}
                      </button>
                    </th>
                    <td className="text-right tabular-nums">{numberLabel(row.units)}</td>
                  </tr>
                ))}
              </DataTable>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>
                  {active * pageSize + 1}–{Math.min((active + 1) * pageSize, rows.length)} of{' '}
                  {rows.length}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={pageButton}
                    disabled={active === 0}
                    onClick={() => setPage(active - 1)}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className={pageButton}
                    disabled={active === last}
                    onClick={() => setPage(active + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          ) : (
            <p className="mt-3 text-sm text-muted">
              {data.items.length
                ? 'No commodities match your search.'
                : 'No complete weeks with recorded commodity demand.'}
            </p>
          )}
          {data.from_date && data.to_date && (
            <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
              {dateLabel(data.from_date)} – {dateLabel(data.to_date)}
            </p>
          )}
        </>
      )}
    </Panel>
  )
}
