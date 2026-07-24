import { useEffect, useState } from "react";
import { API, rupee } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/context/AuthContext";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { ArrowUpRight, ArrowDownRight, TrendingUp, Wallet, Receipt, IndianRupee, Loader2 } from "lucide-react";

const StatCard = ({ label, value, tone, icon: Icon, sub, testId }) => (
  <div
    data-testid={testId}
    className="bg-white border border-zinc-200 rounded-md p-6 transition-transform duration-200 ease-out hover:-translate-y-[2px] hover:shadow-md"
  >
    <div className="flex items-center justify-between mb-4">
      <span className="text-xs uppercase tracking-widest text-zinc-500">{label}</span>
      <div
        className={`w-8 h-8 rounded-md grid place-items-center ${
          tone === "success"
            ? "bg-[#10B981]/10 text-[#059669]"
            : tone === "danger"
            ? "bg-[#EF4444]/10 text-[#DC2626]"
            : tone === "primary"
            ? "bg-[#002FA7]/10 text-[#002FA7]"
            : "bg-zinc-100 text-zinc-700"
        }`}
      >
        <Icon className="w-4 h-4" strokeWidth={1.75} />
      </div>
    </div>
    <div className="font-mono-num text-3xl font-semibold text-zinc-950">{value}</div>
    {sub && <div className="text-xs text-zinc-500 mt-2">{sub}</div>}
  </div>
);

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);

  useEffect(() => {
    API.get("/dashboard/summary").then((r) => setData(r.data));
  }, []);

  if (!data) {
    return (
      <div className="p-8 grid place-items-center min-h-[60vh]">
        <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  const netTone = data.net_balance >= 0 ? "success" : "danger";

  return (
    <div className="p-6 md:p-8 max-w-[1600px]">
      <PageHeader
        title={`Hi, ${user.name.split(" ")[0]}`}
        subtitle={`Today · ${new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6 mb-8">
        <StatCard
          testId="stat-today-collection"
          label="Today's Collection"
          value={rupee(data.today_collection)}
          tone="success"
          icon={Wallet}
          sub={`${data.count_collections_today} entries`}
        />
        <StatCard
          testId="stat-today-expense"
          label="Today's Expenses"
          value={rupee(data.today_expense)}
          tone="danger"
          icon={Receipt}
          sub={`${data.count_expenses_today} entries`}
        />
        <StatCard
          testId="stat-net-balance"
          label="Net Balance"
          value={rupee(data.net_balance)}
          tone={netTone}
          icon={data.net_balance >= 0 ? ArrowUpRight : ArrowDownRight}
          sub="Collection − Expenses"
        />
        <StatCard
          testId="stat-modes"
          label="Payment Modes"
          value={Object.keys(data.mode_wise || {}).length}
          tone="primary"
          icon={IndianRupee}
          sub={Object.keys(data.mode_wise || {}).join(" · ") || "No entries"}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        <div className="lg:col-span-2 bg-white border border-zinc-200 rounded-md p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="font-heading font-semibold text-zinc-950">7-day Trend</div>
              <div className="text-xs text-zinc-500">Collections vs Expenses</div>
            </div>
            <TrendingUp className="w-4 h-4 text-zinc-400" />
          </div>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.trend} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#e5e7eb" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tickFormatter={(v) => v.slice(5)} tick={{ fontSize: 11, fill: "#71717a" }} />
                <YAxis tick={{ fontSize: 11, fill: "#71717a" }} width={70} />
                <Tooltip
                  contentStyle={{ borderRadius: 6, border: "1px solid #e5e7eb", fontSize: 12 }}
                  formatter={(v) => rupee(v)}
                />
                <Line type="monotone" dataKey="collection" stroke="#059669" strokeWidth={2} dot={{ r: 3 }} name="Collection" />
                <Line type="monotone" dataKey="expense" stroke="#DC2626" strokeWidth={2} dot={{ r: 3 }} name="Expense" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-md p-6">
          <div className="mb-4">
            <div className="font-heading font-semibold text-zinc-950">Today by Mode</div>
            <div className="text-xs text-zinc-500">Cash / UPI / Bank / Card</div>
          </div>
          {Object.keys(data.mode_wise || {}).length === 0 ? (
            <div className="text-sm text-zinc-500 py-8 text-center">No collections yet today</div>
          ) : (
            <ul className="space-y-3">
              {Object.entries(data.mode_wise).map(([k, v]) => (
                <li key={k} className="flex items-center justify-between text-sm">
                  <span className="text-zinc-700">{k}</span>
                  <span className="font-mono-num text-zinc-950">{rupee(v)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="bg-white border border-zinc-200 rounded-md p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="font-heading font-semibold text-zinc-950">Monthly Summary</div>
            <div className="text-xs text-zinc-500">Last 6 months</div>
          </div>
        </div>
        <div className="h-[280px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.monthly} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#e5e7eb" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#71717a" }} />
              <YAxis tick={{ fontSize: 11, fill: "#71717a" }} width={70} />
              <Tooltip
                contentStyle={{ borderRadius: 6, border: "1px solid #e5e7eb", fontSize: 12 }}
                formatter={(v) => rupee(v)}
              />
              <Bar dataKey="collection" fill="#059669" radius={[4, 4, 0, 0]} name="Collection" />
              <Bar dataKey="expense" fill="#DC2626" radius={[4, 4, 0, 0]} name="Expense" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
