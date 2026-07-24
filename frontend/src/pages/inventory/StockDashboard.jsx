import { useEffect, useState } from "react";
import { API } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";
import { Package, Boxes, PackageCheck, PackageMinus, TrendingDown, TriangleAlert, Users, Building2, Loader2 } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const Stat = ({ label, value, icon: Icon, tone, sub, testId }) => (
  <div data-testid={testId} className="bg-white border border-zinc-200 rounded-md p-6 transition-transform duration-200 ease-out hover:-translate-y-[2px] hover:shadow-md">
    <div className="flex items-center justify-between mb-4">
      <span className="text-xs uppercase tracking-widest text-zinc-500">{label}</span>
      <div className={`w-8 h-8 rounded-md grid place-items-center ${
        tone === "primary" ? "bg-[#002FA7]/10 text-[#002FA7]" :
        tone === "success" ? "bg-[#10B981]/10 text-[#059669]" :
        tone === "warn" ? "bg-[#F59E0B]/10 text-[#B45309]" :
        "bg-zinc-100 text-zinc-700"
      }`}>
        <Icon className="w-4 h-4" strokeWidth={1.75} />
      </div>
    </div>
    <div className="font-mono-num text-3xl font-semibold text-zinc-950">{value}</div>
    {sub && <div className="text-xs text-zinc-500 mt-2">{sub}</div>}
  </div>
);

export default function StockDashboard() {
  const [d, setD] = useState(null);

  useEffect(() => {
    API.get("/inventory/dashboard").then((r) => setD(r.data));
  }, []);

  if (!d) return <div className="p-8 grid place-items-center min-h-[60vh]"><Loader2 className="w-6 h-6 animate-spin text-zinc-400" /></div>;

  return (
    <div className="p-6 md:p-8 max-w-[1600px]">
      <PageHeader
        title="Stock Dashboard"
        subtitle="Overview of your inventory position, usage and low-stock alerts"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6 mb-8">
        <Stat testId="stat-current-stock" label="Current Stock" value={Number(d.total_current).toLocaleString("en-IN")} icon={Boxes} tone="primary" sub={`${d.product_count} SKUs`} />
        <Stat testId="stat-used-stock" label="Used Stock" value={Number(d.total_used).toLocaleString("en-IN")} icon={PackageCheck} tone="success" sub="Assigned or consumed" />
        <Stat testId="stat-purchased" label="Total Purchased" value={Number(d.total_in).toLocaleString("en-IN")} icon={Package} tone="warn" sub="All-time inbound" />
        <Stat testId="stat-returned" label="Returned" value={Number(d.total_returned).toLocaleString("en-IN")} icon={PackageMinus} tone="zinc" sub="Sent back to vendor" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {/* By category */}
        <div className="lg:col-span-2 bg-white border border-zinc-200 rounded-md p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="font-heading font-semibold text-zinc-950">By Category</div>
              <div className="text-xs text-zinc-500">Current vs Used stock distribution</div>
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Products</TableHead>
                <TableHead className="text-right">Current</TableHead>
                <TableHead className="text-right">Used</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {d.by_category.length === 0 && (
                <TableRow><TableCell colSpan={4} className="text-center py-8 text-zinc-500">No stock recorded yet.</TableCell></TableRow>
              )}
              {d.by_category.map((c) => (
                <TableRow key={c.name}>
                  <TableCell>{c.name}</TableCell>
                  <TableCell className="text-right font-mono-num">{c.products}</TableCell>
                  <TableCell className="text-right font-mono-num font-semibold">{c.current}</TableCell>
                  <TableCell className="text-right font-mono-num text-[#059669]">{c.used}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Low stock alert */}
        <div className="bg-white border border-zinc-200 rounded-md p-6">
          <div className="flex items-center gap-2 mb-4">
            <TriangleAlert className="w-4 h-4 text-[#B45309]" />
            <div className="font-heading font-semibold text-zinc-950">Low Stock</div>
          </div>
          {d.low_stock.length === 0 ? (
            <div className="text-sm text-zinc-500 py-8 text-center">Nothing critical.</div>
          ) : (
            <ul className="space-y-2">
              {d.low_stock.map((p) => (
                <li key={p.id} className="flex items-center justify-between text-sm py-1.5 border-b border-zinc-100 last:border-0">
                  <div className="min-w-0">
                    <div className="font-medium text-zinc-950 truncate">{p.name}</div>
                    <div className="text-xs text-zinc-500">{p.category}</div>
                  </div>
                  <span className={`font-mono-num text-sm font-semibold ${p.current_stock <= 0 ? "text-[#DC2626]" : "text-[#B45309]"}`}>{p.current_stock}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="bg-white border border-zinc-200 rounded-md p-6">
        <div className="flex items-center gap-2 mb-4">
          <TrendingDown className="w-4 h-4 text-zinc-500" />
          <div className="font-heading font-semibold text-zinc-950">Top Used Products</div>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>Category</TableHead>
              <TableHead className="text-right">Used</TableHead>
              <TableHead className="text-right">Current</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {d.top_used.length === 0 && (
              <TableRow><TableCell colSpan={4} className="text-center py-8 text-zinc-500">No usage yet.</TableCell></TableRow>
            )}
            {d.top_used.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="font-medium">{p.name}</TableCell>
                <TableCell className="text-zinc-600">{p.category}</TableCell>
                <TableCell className="text-right font-mono-num text-[#059669]">{p.used_stock}</TableCell>
                <TableCell className="text-right font-mono-num">{p.current_stock}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
