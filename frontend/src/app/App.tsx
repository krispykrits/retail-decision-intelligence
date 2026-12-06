import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell'
import { NotFoundPage } from '../pages/NotFoundPage'
import { WorkspacePage } from '../pages/WorkspacePage'
import {
  commandCenterPath,
  customerIntelligencePath,
  dataOperationsPath,
  externalFactorsPath,
  forecastAccuracyPath,
  forecastEvidencePath,
  forecastStudioPath,
  household360Path,
  householdPurchaseHistoryPath,
  householdProfileRoute,
  retentionPath,
  workspaces,
  type Workspace,
} from './workspaces'
import { RequireAccount } from '../auth/RequireAccount'
import { AccountPage } from '../features/accounts/AccountPage'
import { DataOperationsPage } from '../features/data-operations/DataOperationsPage'
import { CommandCenterPage } from '../features/dashboard/CommandCenterPage'

import { CustomerValuePage } from '../features/customer-value/CustomerValuePage'
import { ExternalFactorsPage } from '../features/external-factors/ExternalFactorsPage'
import { RetentionPage } from '../features/retention/RetentionPage'
import { HouseholdEngagementPage } from '../features/retention/HouseholdEngagementPage'
import {
  ForecastAccuracyPage,
  ForecastEvidencePage,
} from '../features/forecast-accuracy/ForecastAccuracyPage'
import { DemandOutlookPage } from '../features/forecast-studio/DemandOutlookPage'
import { HouseholdProfilePage } from '../features/households/HouseholdProfilePage'
import { PurchaseHistoryPage } from '../features/households/PurchaseHistoryPage'
import { HouseholdValuePage } from '../features/customer-value/HouseholdValuePage'

const workspacePages: Partial<Record<Workspace['path'], typeof CommandCenterPage>> = {
  [commandCenterPath]: CommandCenterPage,
  [dataOperationsPath]: DataOperationsPage,
  [forecastStudioPath]: DemandOutlookPage,
  [customerIntelligencePath]: CustomerValuePage,
  [household360Path]: HouseholdProfilePage,
}

export function App() {
  return (
    <Routes>
      <Route path="/account/:mode" element={<AccountPage />} />
      <Route element={<RequireAccount />}>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to={commandCenterPath} replace />} />
          {workspaces.map((workspace) => {
            const Page = workspacePages[workspace.path]
            return (
              <Route
                key={workspace.path}
                path={workspace.path}
                element={Page ? <Page /> : <WorkspacePage workspace={workspace} />}
              />
            )
          })}
          <Route
            path={`${customerIntelligencePath}/households/:householdId`}
            element={<HouseholdValuePage />}
          />
          <Route path={forecastAccuracyPath} element={<ForecastAccuracyPage />} />
          <Route path={forecastEvidencePath} element={<ForecastEvidencePage />} />
          <Route path={externalFactorsPath} element={<ExternalFactorsPage />} />
          <Route path={retentionPath} element={<RetentionPage />} />
          <Route path={householdProfileRoute} element={<HouseholdProfilePage />} />
          <Route path={householdPurchaseHistoryPath} element={<PurchaseHistoryPage />} />
          <Route path={`${household360Path}/:householdId`} element={<HouseholdEngagementPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  )
}
