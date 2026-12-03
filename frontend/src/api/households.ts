import { client } from './client'
import type { components, paths } from './schema'

export type HouseholdProfile = components['schemas']['HouseholdProfile']
export type PurchaseHistory = components['schemas']['PurchaseHistory']
export type PurchaseFilters = NonNullable<
  paths['/api/v1/households/{id}/transactions']['get']['parameters']['query']
>

export async function getHousehold(id: string, signal: AbortSignal) {
  const { data, response } = await client.GET('/api/v1/households/{id}', {
    params: { path: { id } },
    signal,
  })
  if (data) return { profile: data }
  if (response.status === 404) return { message: 'Household not found. Try another ID.' }
  if (response.status === 409)
    return { message: 'Enter the full household ID with its leading zeroes.' }
  if (response.status === 422) return { message: 'Enter a household ID with 1–32 digits.' }
  throw new Error('Could not load the household.')
}

export async function getPurchaseHistory(id: string, query: PurchaseFilters, signal: AbortSignal) {
  const { data } = await client.GET('/api/v1/households/{id}/transactions', {
    params: { path: { id }, query },
    signal,
  })
  if (!data) throw new Error('Could not load purchase records.')
  return data
}
