import { csrfHeaders } from './accounts'
import { client } from './client'
import type { components, paths } from './schema'

export type ExternalImpact = components['schemas']['ExternalImpact']
export type CalendarSource = components['schemas']['CalendarSource']
export type ExternalQuery = NonNullable<
  paths['/api/v1/external/impact']['get']['parameters']['query']
>
export type ExternalMetric = NonNullable<ExternalQuery['metric']>

export async function getExternalImpact(query: ExternalQuery, signal: AbortSignal) {
  const { data } = await client.GET('/api/v1/external/impact', { params: { query }, signal })
  if (!data) throw new Error('Could not load the holiday analysis.')
  return data
}

export async function getExternalCommodities(signal: AbortSignal) {
  const { data } = await client.GET('/api/v1/external/commodities', { signal })
  if (!data) throw new Error('Could not load the commodity filter.')
  return data
}

export async function refreshExternalCalendar() {
  const { data } = await client.POST('/api/v1/admin/external/refresh', {
    headers: await csrfHeaders(),
  })
  if (!data || data.status !== 'available') throw new Error('Could not refresh the calendar.')
}
