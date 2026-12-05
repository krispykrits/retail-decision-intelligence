import { client } from './client'
import type { components, paths } from './schema'

export type HouseholdProfile = components['schemas']['HouseholdProfile']
export type PurchaseRows = components['schemas']['PurchaseRows']
export type PurchaseSummary = components['schemas']['PurchaseSummary']
export type PurchaseScope = NonNullable<
  paths['/api/v1/households/{id}/transactions/summary']['get']['parameters']['query']
>
export type PurchaseFilters = NonNullable<
  paths['/api/v1/households/{id}/transactions/rows']['get']['parameters']['query']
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

export async function getPurchaseRows(id: string, query: PurchaseFilters, signal: AbortSignal) {
  const { data } = await client.GET('/api/v1/households/{id}/transactions/rows', {
    params: { path: { id }, query },
    signal,
  })
  if (!data) throw new Error('Could not load purchase records.')
  return data
}

export async function getPurchaseSummary(id: string, query: PurchaseScope, signal: AbortSignal) {
  const { data } = await client.GET('/api/v1/households/{id}/transactions/summary', {
    params: { path: { id }, query },
    signal,
  })
  if (!data) throw new Error('Could not load purchase totals.')
  return data
}

export type ChooserCriteria = NonNullable<
  paths['/api/v1/households/summary']['get']['parameters']['query']
>
export type ChooserSummary = components['schemas']['ChooserSummary']
export type HouseholdChoices = components['schemas']['HouseholdChoices']
export type ChooserFilters = NonNullable<paths['/api/v1/households']['get']['parameters']['query']>

export async function getHouseholdChoices(query: ChooserFilters, signal: AbortSignal) {
  const { data, response } = await client.GET('/api/v1/households', {
    params: { query },
    signal,
  })
  if (data) return { choices: data }
  if (response.status === 409) {
    return { message: 'Enter the full household ID with its leading zeroes.' }
  }
  if (response.status === 422) return { message: 'Check the household filters and try again.' }
  throw new Error('Could not load households.')
}

export async function getChooserSummary(query: ChooserCriteria, signal: AbortSignal) {
  const { data } = await client.GET('/api/v1/households/summary', { params: { query }, signal })
  if (!data) throw new Error('Could not load chooser totals.')
  return data
}

export type HouseholdSummary = components['schemas']['HouseholdSummary']
export type HouseholdTrends = components['schemas']['HouseholdTrends']

export async function getHouseholdSummary(id: string, query: PurchaseScope, signal: AbortSignal) {
  const { data } = await client.GET('/api/v1/households/{id}/summary', {
    params: { path: { id }, query },
    signal,
  })
  if (!data)
    throw new Error('Could not load household summary. Check your date and region filters.')
  return data
}

export async function getHouseholdTrends(id: string, query: PurchaseScope, signal: AbortSignal) {
  const { data } = await client.GET('/api/v1/households/{id}/trends', {
    params: { path: { id }, query },
    signal,
  })
  if (!data) throw new Error('Could not load household trend. Check your date and region filters.')
  return data
}
