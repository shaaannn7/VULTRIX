import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DemoProvider } from "./app/DemoContext";
import { WorkspaceProvider } from "./app/WorkspaceContext";
import { AppShell } from "./components/layout/AppShell";
import { DashboardPage } from "./features/dashboard/DashboardPage";
import {
  DemoAssetsPage,
  DemoCveIntelPage,
  DemoFindingsPage,
  DemoReportsPage,
  DemoScansPage,
} from "./features/demo/DemoSecurityPages";
import { ApiKeysPage } from "./features/settings/ApiKeysPage";
import { AuditLogsPage } from "./features/settings/AuditLogsPage";
import { GovernancePage } from "./features/settings/GovernancePage";
import { MembersPage } from "./features/settings/MembersPage";

const queryClient = new QueryClient();

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WorkspaceProvider>
        <DemoProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<AppShell />}>
                <Route index element={<DashboardPage />} />
                <Route path="security/assets" element={<DemoAssetsPage />} />
                <Route path="security/scans" element={<DemoScansPage />} />
                <Route path="security/findings" element={<DemoFindingsPage />} />
                <Route path="security/cve-intel" element={<DemoCveIntelPage />} />
                <Route path="security/reports" element={<DemoReportsPage />} />
                <Route path="settings/governance" element={<GovernancePage />} />
                <Route path="settings/members" element={<MembersPage />} />
                <Route path="settings/api-keys" element={<ApiKeysPage />} />
                <Route path="settings/audit-logs" element={<AuditLogsPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </DemoProvider>
      </WorkspaceProvider>
    </QueryClientProvider>
  );
}

export default App;
