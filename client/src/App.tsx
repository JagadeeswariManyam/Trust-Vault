import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { DashboardLayout } from './layouts/DashboardLayout';
import { AdminGovernancePage } from './pages/AdminGovernancePage';
import { AuditTrailPage } from './pages/AuditTrailPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { MyDocumentsPage } from './pages/MyDocumentsPage';
import { OverviewPage } from './pages/OverviewPage';
import { ProfilePage } from './pages/ProfilePage';
import { RegisterPage } from './pages/RegisterPage';
import { SharedAccessPage } from './pages/SharedAccessPage';
import { SharedWithMePage } from './pages/SharedWithMePage';
import { UploadDocumentPage } from './pages/UploadDocumentPage';

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<OverviewPage />} />
            <Route path="documents" element={<MyDocumentsPage />} />
            <Route path="shared-with-me" element={<SharedWithMePage />} />
            <Route path="upload" element={<UploadDocumentPage />} />
            <Route path="shared-access" element={<SharedAccessPage />} />
            <Route path="audit" element={<AuditTrailPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route
              path="admin"
              element={
                <ProtectedRoute requireAdmin>
                  <AdminGovernancePage />
                </ProtectedRoute>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
