export const commandCenterPath = '/command-center'
export const customerIntelligencePath = '/customers'
export const externalFactorsPath = `${customerIntelligencePath}/external-factors`
export const retentionPath = `${customerIntelligencePath}/retention`
export const forecastStudioPath = '/forecast'
export const forecastAccuracyPath = `${forecastStudioPath}/accuracy`
export const forecastEvidencePath = `${forecastStudioPath}/evidence`
export const household360Path = '/households'
export const householdProfileRoute = `${household360Path}/:householdId/profile`
export function householdProfilePath(id: string) {
  return `${household360Path}/${encodeURIComponent(id)}/profile`
}
export const householdPurchaseHistoryPath = `${household360Path}/:householdId/purchases`

export function householdPurchasePath(id: string) {
  return `${household360Path}/${encodeURIComponent(id)}/purchases`
}
export const dataOperationsPath = '/data'

export const workspaces = [
  {
    path: commandCenterPath,
    title: 'Command Center',
    description:
      'Compare retail performance across periods and investigate changes in spend, sales volume, and household shopping activity.',
  },
  {
    path: customerIntelligencePath,
    title: 'Customer Intelligence',
    description: 'Household behavior, value, and retention.',
  },
  {
    path: '/merchandise',
    title: 'Merchandise Intelligence',
    description: 'Category, product, and brand analysis.',
  },
  {
    path: '/baskets',
    title: 'Basket Explorer',
    description: 'Basket composition and purchase relationships.',
  },
  {
    path: forecastStudioPath,
    title: 'Demand Forecasts',
    description: 'Compare weekly commodity forecasts with recorded demand.',
  },
  {
    path: household360Path,
    title: 'Household 360',
    description: 'Review the purchase records behind household spending.',
  },
  {
    path: dataOperationsPath,
    title: 'Data Operations',
    description: 'Dataset uploads and import results.',
  },
] as const

export type Workspace = (typeof workspaces)[number]
