import { useMemo } from 'react'
import type { PurchaseScope } from '../../api/households'

export const presetName = 'aug_dec_last_seven_days'
export const regions = ['EAST', 'CENTRAL', 'WEST', 'SOUTH'] as const

export function useHouseholdScope(search: URLSearchParams) {
  const start = search.get('start') || undefined
  const end = search.get('end') || undefined
  const region = regions.find((entry) => entry === search.get('region'))
  const yearEntry = Number(search.get('year'))
  const year =
    search.get('preset') === presetName &&
    Number.isInteger(yearEntry) &&
    yearEntry >= 1 &&
    yearEntry <= 9999
      ? yearEntry
      : undefined
  const preset = year ? presetName : undefined
  return useMemo<PurchaseScope>(
    () => ({ start, end, region, preset, year }),
    [start, end, region, preset, year],
  )
}

export function scopeSearch(scope: PurchaseScope) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(scope)) {
    if (value != null) params.set(key, String(value))
  }
  return params.toString()
}
