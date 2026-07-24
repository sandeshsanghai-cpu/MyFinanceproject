import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import {
  LayoutDashboard,
  Wallet,
  Receipt,
  FileText,
  BarChart3,
  Users,
  Layers,
  Tags,
  ScrollText,
  LogOut,
  ChevronsLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useState } from "react";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ["super_admin", "admin", "user"] },
  { to: "/collections", label: "Collections", icon: Wallet, roles: ["super_admin", "admin", "user"] },
  { to: "/expenses", label: "Expenses", icon: Receipt, roles: ["super_admin", "admin", "user"] },
  { to: "/daily-sheet", label: "Daily Sheet", icon: FileText, roles: ["super_admin", "admin", "user"] },
  { to: "/reports", label: "Reports", icon: BarChart3, roles: ["super_admin", "admin"] },
  { to: "/users", label: "Users", icon: Users, roles: ["super_admin", "admin"] },
  { to: "/categories", label: "Categories", icon: Tags, roles: ["super_admin"] },
  { to: "/modules", label: "Modules", icon: Layers, roles: ["super_admin"] },
  { to: "/audit-logs", label: "Audit Logs", icon: ScrollText, roles: ["super_admin", "admin"] },
];

const roleLabel = (r) =>
  ({ super_admin: "Super Admin", admin: "Admin", user: "User" }[r] || r);

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);

  const doLogout = async () => {
    await logout();
    navigate("/login");
  };

  const initials = (user?.name || "U")
    .split(" ")
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex min-h-screen bg-[#F9FAFB]">
      {/* Sidebar */}
      <aside
        data-testid="sidebar"
        className={`${collapsed ? "w-[72px]" : "w-64"} print:hidden shrink-0 border-r border-zinc-200 bg-white flex flex-col transition-[width] duration-200`}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-zinc-200">
          {!collapsed && (
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-md bg-[#002FA7] grid place-items-center text-white font-heading font-bold">
                F
              </div>
              <span className="font-heading font-semibold text-zinc-950">FinCRM</span>
            </div>
          )}
          <button
            data-testid="toggle-sidebar-btn"
            onClick={() => setCollapsed((v) => !v)}
            className="p-1.5 rounded-md hover:bg-zinc-100 text-zinc-500 hover:text-zinc-900 transition-colors"
            aria-label="Toggle sidebar"
          >
            <ChevronsLeft className={`w-4 h-4 transition-transform ${collapsed ? "rotate-180" : ""}`} />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV.filter((i) => i.roles.includes(user?.role)).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              data-testid={`nav-${item.to.replace("/", "")}`}
              className={({ isActive }) =>
                `group flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                  isActive
                    ? "bg-[#002FA7] text-white"
                    : "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950"
                }`
              }
            >
              <item.icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-zinc-200">
          {!collapsed ? (
            <div className="flex items-center gap-3 px-2 py-2">
              <Avatar className="w-8 h-8">
                <AvatarFallback className="bg-zinc-900 text-white text-xs">{initials}</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-zinc-950 truncate" data-testid="current-user-name">
                  {user?.name}
                </div>
                <div className="text-xs text-zinc-500 truncate">{roleLabel(user?.role)}</div>
              </div>
              <button
                data-testid="logout-btn"
                onClick={doLogout}
                className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
                aria-label="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              data-testid="logout-btn"
              onClick={doLogout}
              className="w-full grid place-items-center p-2 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 min-w-0">
        <Outlet />
      </main>
    </div>
  );
}
