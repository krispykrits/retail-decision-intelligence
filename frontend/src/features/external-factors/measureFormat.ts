import type { ExternalMetric } from '../../api/externalFactors'
import { moneyLabel } from '../../lib/format'

const averageUnits = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

export function measureFormat(metric: ExternalMetric) {
  return metric === 'spend'
    ? moneyLabel
    : (value: string | number) => averageUnits.format(Number(value))
}
