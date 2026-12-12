import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import AppShell from './components/AppShell';
import LoginPage from './pages/LoginPage';
import PlaceholderDashboard from './pages/PlaceholderDashboard';
import WarehouseSettingsPage from './pages/WarehouseSettingsPage';
import ProductsPage from './pages/ProductsPage';
import PartiesPage from './pages/PartiesPage';
import InvoicesPage from './pages/InvoicesPage';
import InvoiceBuilderPage from './pages/InvoiceBuilderPage';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-sm">
        در حال بارگذاری...
      </div>
    );
  }
  return user ? children : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route index element={<PlaceholderDashboard />} />
            <Route path="settings/warehouse" element={<WarehouseSettingsPage />} />
            <Route path="products" element={<ProductsPage />} />
            <Route path="parties" element={<PartiesPage />} />
            <Route path="invoices" element={<InvoicesPage />} />
            <Route path="invoices/new" element={<InvoiceBuilderPage />} />
            <Route path="invoices/:id" element={<InvoiceBuilderPage />} />
            <Route path="*" element={<PlaceholderDashboard />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
