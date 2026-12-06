import { client } from './client'
import type { components, paths } from './schema'

export type ForecastOverview = components['schemas']['ForecastOverview']
export type ForecastSeries = components['schemas']['ForecastSeries']
export type ForecastRun = components['schemas']['ForecastRun']
export type ForecastWeek = components['schemas']['ForecastWeek']
export type CommodityDemand = components['schemas']['CommodityDemand']
export type ForecastScope = Pick<
  NonNullable<paths['/api/v1/forecasts/overview']['get']['parameters']['query']>,
  'commodity' | 'region'
>
export type OutlookScope = ForecastScope & { run_id?: string; as_of?: string }

export async function getForecastOverview(query: ForecastScope, signal: AbortSignal) {
  const { data } = await client.GET('/api/v1/forecasts/overview', { params: { query }, signal })
  if (!data) throw new Error('Forecast coverage is unavailable.')
  return data
}

export async function getForecastSeries(
  query: OutlookScope & { commodity: string },
  signal: AbortSignal,
) {
  const { data } = await client.GET('/api/v1/forecasts/series', { params: { query }, signal })
  if (!data) throw new Error('Weekly demand is unavailable.')
  return data
}

export async function getForecastRun(id: string, signal: AbortSignal) {
  const { data, response } = await client.GET('/api/v1/forecasts/runs/{id}', {
    params: { path: { id } },
    signal,
  })
  if (response.status === 404) return null
  if (!data) throw new Error('Forecast details are unavailable.')
  return data
}

export async function getCommodityDemand(region: string | undefined, signal: AbortSignal) {
  const { data } = await client.GET('/api/v1/forecasts/commodity-demand', {
    params: { query: { region } },
    signal,
  })
  if (!data) throw new Error('Commodity demand is unavailable.')
  return data
}
