import { NavLink, useLocation } from 'react-router-dom'
import {
  forecastAccuracyPath,
  forecastEvidencePath,
  forecastStudioPath,
} from '../../app/workspaces'
import { WorkspaceHeader } from '../../components/layout/WorkspaceHeader'

const sections = [
  { label: 'Demand Outlook', path: forecastStudioPath },
  { label: 'Scenario Explorer', path: null },
  { label: 'Forecast Accuracy', path: forecastAccuracyPath },
  { label: 'Forecast Evidence', path: forecastEvidencePath },
]

export function ForecastHeader() {
  const location = useLocation()
  const base = 'shrink-0 border-b-2 px-3 py-2 text-sm'

  function searchFor(path: string) {
    const query = new URLSearchParams(location.search)
    if (path === forecastStudioPath) {
      query.delete('check_id')
    } else {
      const run = query.get('run_id')
      if (run) query.set('check_id', run)
      query.delete('run_id')
      query.delete('as_of')
    }
    return query.toString()
  }

  return (
    <>
      <WorkspaceHeader path={forecastStudioPath} />
      <nav
        aria-label="Demand Forecasts sections"
        className="flex gap-1 overflow-x-auto border-b border-line"
      >
        {sections.map(({ label, path }) =>
          path ? (
            <NavLink
              key={label}
              to={{ pathname: path, search: searchFor(path) }}
              end
              className={({ isActive }) =>
                `${base} ${isActive ? 'border-brand font-semibold text-link' : 'border-transparent text-muted hover:text-link'}`
              }
            >
              {label}
            </NavLink>
          ) : (
            <span
              key={label}
              aria-disabled="true"
              className={`${base} border-transparent text-muted`}
            >
              {label}
            </span>
          ),
        )}
      </nav>
    </>
  )
}
