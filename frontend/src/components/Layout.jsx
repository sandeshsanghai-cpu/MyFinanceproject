import { NavLink, Outlet, useNavigate, useLocation } from "react-router-dom";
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
  ChevronDown,
  Landmark,
  Settings,
  Building2,
  Bell,
  Boxes,
  PackagePlus,
  PackageCheck,
  PackageMinus,
  Truck,
  Package,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useEffect, useState } from "react";

// Navigation model. Groups have children (dropdown); items are top-level.
const NAV = [
  {
    type: "item",
    to: "/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    roles: ["super_admin", "admin", "user"],
  },
  {
    type: "group",
    key: "finance",
    label: "Finance",
    icon: Landmark,
    roles: ["super_admin", "admin", "user"],
    children: [
      { to: "/collections", label: "Collections", icon: Wallet, roles: ["super_admin", "admin", "user"] },
      { to: "/expenses", label: "Expenses", icon: Receipt, roles: ["super_admin", "admin", "user"] },
      { to: "/daily-sheet", label: "Daily Sheet", icon: FileText, roles: ["super_admin", "admin", "user"] },
      { to: "/reports", label: "Reports", icon: BarChart3, roles: ["super_admin", "admin"] },
    ],
  },
  {
    type: "group",
    key: "inventory",
    label: "Inventory",
    icon: Boxes,
    roles: ["super_admin", "admin", "user"],
    children: [
      { to: "/inventory", label: "Stock Dashboard", icon: LayoutDashboard, roles: ["super_admin", "admin", "user"] },
      { to: "/inventory/purchase", label: "Purchase Entry", icon: PackagePlus, roles: ["super_admin", "admin", "user"] },
      { to: "/inventory/usage", label: "Product Usage", icon: PackageCheck, roles: ["super_admin", "admin", "user"] },
      { to: "/inventory/return", label: "Stock Return", icon: PackageMinus, roles: ["super_admin", "admin", "user"] },
      { to: "/inventory/vendors", label: "Vendor Data", icon: Truck, roles: ["super_admin", "admin", "user"] },
    ],
  },
  {
    type: "group",
    key: "settings",
    label: "Settings",
    icon: Settings,
    roles: ["super_admin", "admin", "user"],
    children: [
      { to: "/business-profile", label: "Business Profile", icon: Building2, roles: ["super_admin", "admin"] },
      { to: "/notifications", label: "My Notifications", icon: Bell, roles: ["super_admin", "admin", "user"] },
      { to: "/categories", label: "Expense Categories", icon: Tags, roles: ["super_admin"] },
      { to: "/product-categories", label: "Product Categories", icon: Package, roles: ["super_admin", "admin"] },
      { to: "/vendors", label: "Vendors", icon: Truck, roles: ["super_admin", "admin"] },
      { to: "/users", label: "Users", icon: Users, roles: ["super_admin", "admin"] },
      { to: "/modules", label: "Modules", icon: Layers, roles: ["super_admin"] },
      { to: "/audit-logs", label: "Audit Logs", icon: ScrollText, roles: ["super_admin", "admin"] },
    ],
  },
];

const roleLabel = (r) =>
  ({ super_admin: "Super Admin", admin: "Admin", user: "User" }[r] || r);

const filterByRole = (node, role) => {
  if (!node.roles.includes(role)) return null;
  if (node.type === "group") {
    const children = node.children.filter((c) => c.roles.includes(role));
    if (children.length === 0) return null;
    return { ...node, children };
  }
  return node;
};

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [openGroups, setOpenGroups] = useState({ finance: true, settings: true, inventory: true });

  // Ensure the group containing the active route is expanded
  useEffect(() => {
    const g = NAV.find(
      (n) => n.type === "group" && n.children.some((c) => location.pathname.startsWith(c.to))
    );
    if (g) setOpenGroups((prev) => ({ ...prev, [g.key]: true }));
  }, [location.pathname]);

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

  const visibleNav = NAV.map((n) => filterByRole(n, user?.role)).filter(Boolean);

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
          {visibleNav.map((node) => {
            if (node.type === "item") {
              return (
                <NavLink
                  key={node.to}
                  to={node.to}
                  data-testid={`nav-${node.to.replace("/", "")}`}
                  className={({ isActive }) =>
                    `group flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                      isActive
                        ? "bg-[#002FA7] text-white"
                        : "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950"
                    }`
                  }
                >
                  <node.icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  {!collapsed && <span className="truncate">{node.label}</span>}
                </NavLink>
              );
            }
            // Group
            const isOpen = collapsed ? true : !!openGroups[node.key];
            const anyActive = node.children.some((c) => location.pathname.startsWith(c.to));
            return (
              <div key={node.key} className="space-y-1">
                <button
                  type="button"
                  data-testid={`nav-group-${node.key}`}
                  onClick={() =>
                    !collapsed && setOpenGroups((p) => ({ ...p, [node.key]: !p[node.key] }))
                  }
                  className={`w-full group flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                    anyActive
                      ? "text-zinc-950 font-medium"
                      : "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950"
                  }`}
                >
                  <node.icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  {!collapsed && (
                    <>
                      <span className="flex-1 text-left truncate">{node.label}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${
                          isOpen ? "rotate-0" : "-rotate-90"
                        }`}
                      />
                    </>
                  )}
                </button>
                {isOpen && (
                  <div
                    className={`${collapsed ? "" : "ml-3 pl-3 border-l border-zinc-200"} space-y-1`}
                  >
                    {node.children.map((c) => (
                      <NavLink
                        key={c.to}
                        to={c.to}
                        data-testid={`nav-${c.to.replace("/", "")}`}
                        className={({ isActive }) =>
                          `flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                            isActive
                              ? "bg-[#002FA7] text-white"
                              : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                          }`
                        }
                      >
                        <c.icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                        {!collapsed && <span className="truncate">{c.label}</span>}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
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
