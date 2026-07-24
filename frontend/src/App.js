import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "@/context/AuthContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import Layout from "@/components/Layout";
import Login from "@/pages/Login";
import Dashboard from "@/pages/Dashboard";
import Collections from "@/pages/Collections";
import Expenses from "@/pages/Expenses";
import Users from "@/pages/Users";
import Categories from "@/pages/Categories";
import Modules from "@/pages/Modules";
import Reports from "@/pages/Reports";
import DailySheet from "@/pages/DailySheet";
import AuditLogs from "@/pages/AuditLogs";
import BusinessProfile from "@/pages/BusinessProfile";
import Notifications from "@/pages/Notifications";
import StockDashboard from "@/pages/inventory/StockDashboard";
import PurchaseEntry from "@/pages/inventory/PurchaseEntry";
import ProductUsage from "@/pages/inventory/ProductUsage";
import StockReturn from "@/pages/inventory/StockReturn";
import InventoryVendors from "@/pages/inventory/Vendors";
import ProductCategories from "@/pages/inventory/ProductCategories";
import { Toaster } from "sonner";

function App() {
  return (
    <div className="App">
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<ProtectedRoute />}>
              <Route element={<Layout />}>
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/collections" element={<Collections />} />
                <Route path="/expenses" element={<Expenses />} />
                <Route path="/daily-sheet" element={<DailySheet />} />
                <Route path="/notifications" element={<Notifications />} />
                <Route path="/inventory" element={<StockDashboard />} />
                <Route path="/inventory/purchase" element={<PurchaseEntry />} />
                <Route path="/inventory/usage" element={<ProductUsage />} />
                <Route path="/inventory/return" element={<StockReturn />} />
                <Route path="/inventory/vendors" element={<InventoryVendors readOnly />} />
              </Route>
            </Route>
            <Route element={<ProtectedRoute roles={["super_admin", "admin"]} />}>
              <Route element={<Layout />}>
                <Route path="/reports" element={<Reports />} />
                <Route path="/users" element={<Users />} />
                <Route path="/audit-logs" element={<AuditLogs />} />
                <Route path="/business-profile" element={<BusinessProfile />} />
                <Route path="/product-categories" element={<ProductCategories />} />
                <Route path="/vendors" element={<InventoryVendors />} />
              </Route>
            </Route>
            <Route element={<ProtectedRoute roles={["super_admin"]} />}>
              <Route element={<Layout />}>
                <Route path="/categories" element={<Categories />} />
                <Route path="/modules" element={<Modules />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BrowserRouter>
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              background: "white",
              border: "1px solid #e5e7eb",
              color: "#09090b",
              fontFamily: "IBM Plex Sans, sans-serif",
            },
          }}
        />
      </AuthProvider>
    </div>
  );
}

export default App;
