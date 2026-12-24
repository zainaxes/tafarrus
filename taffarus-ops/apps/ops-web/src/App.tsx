import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { AppealsPage } from "./pages/AppealsPage";
import { ContentPage } from "./pages/ContentPage";
import { CreatorsPage } from "./pages/CreatorsPage";
import { DiscoveryPage } from "./pages/DiscoveryPage";
import { HomePage } from "./pages/HomePage";
import { ReportsPage } from "./pages/ReportsPage";
import { StorageIaPage } from "./pages/StorageIaPage";
import { StorageR2Page } from "./pages/StorageR2Page";
import { SystemPage } from "./pages/SystemPage";
import { TadabburPage } from "./pages/TadabburPage";
import { UsersPage } from "./pages/UsersPage";

export function App() {
  return (
    <AppShell>
      <ErrorBoundary>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/users" element={<UsersPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/appeals" element={<AppealsPage />} />
          <Route path="/content" element={<ContentPage />} />
          <Route path="/tadabbur" element={<TadabburPage />} />
          <Route path="/creators" element={<CreatorsPage />} />
          <Route path="/discovery" element={<DiscoveryPage />} />
          <Route path="/system" element={<SystemPage />} />
          <Route path="/storage/r2" element={<StorageR2Page />} />
          <Route path="/storage/ia" element={<StorageIaPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ErrorBoundary>
    </AppShell>
  );
}
