import { useState } from "react";
import { API, rupee, formatApiError } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { Download, Play } from "lucide-react";

const KINDS = [
  { value: "combined", label: "Combined" },
  { value: "collection", label: "Collections only" },
  { value: "expense", label: "Expenses only" },
];

const firstOfMonth = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
};
const todayISO = () => new Date().toISOString().slice(0, 10);

export default function Reports() {
  const [dateFrom, setDateFrom] = useState(firstOfMonth());
  const [dateTo, setDateTo] = useState(todayISO());
  const [kind, setKind] = useState("combined");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    try {
      const { data } = await API.get("/reports", { params: { date_from: dateFrom, date_to: dateTo, kind } });
      setData(data);
    } catch (e) {
      toast.error(formatApiError(e));
    } finally {
      setLoading(false);
    }
  };

  const downloadPdf = async () => {
    try {
      const resp = await API.get("/reports/pdf", {
        params: { date_from: dateFrom, date_to: dateTo, kind },
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([resp.data]));
      const a = document.createElement("a");
      a.href = url;
      a.download = `report_${dateFrom}_to_${dateTo}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success("PDF downloaded");
    } catch (e) {
      toast.error(formatApiError(e));
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-[1600px]">
      <PageHeader title="Reports" subtitle="Filter, view and export finance data" />

      <div className="bg-white border border-zinc-200 rounded-md p-5 mb-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <Label>From</Label>
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              data-testid="report-date-from"
            />
          </div>
          <div>
            <Label>To</Label>
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              data-testid="report-date-to"
            />
          </div>
          <div>
            <Label>Type</Label>
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger data-testid="report-kind-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-white">
                {KINDS.map((k) => (
                  <SelectItem key={k.value} value={k.value}>
                    {k.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end gap-2">
            <Button
              onClick={run}
              disabled={loading}
              className="bg-[#002FA7] hover:bg-[#002FA7]/90 flex-1"
              data-testid="run-report-btn"
            >
              <Play className="w-4 h-4 mr-1" /> Run
            </Button>
            <Button variant="outline" onClick={downloadPdf} data-testid="download-pdf-btn" disabled={!data}>
              <Download className="w-4 h-4 mr-1" /> PDF
            </Button>
          </div>
        </div>
      </div>

      {data && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {"total_collection" in data && (
              <div className="bg-white border border-zinc-200 rounded-md p-5">
                <div className="text-xs uppercase tracking-widest text-zinc-500 mb-2">Total Collection</div>
                <div className="font-mono-num text-2xl font-semibold text-[#059669]" data-testid="report-total-collection">
                  {rupee(data.total_collection)}
                </div>
              </div>
            )}
            {"total_expense" in data && (
              <div className="bg-white border border-zinc-200 rounded-md p-5">
                <div className="text-xs uppercase tracking-widest text-zinc-500 mb-2">Total Expense</div>
                <div className="font-mono-num text-2xl font-semibold text-[#DC2626]" data-testid="report-total-expense">
                  {rupee(data.total_expense)}
                </div>
              </div>
            )}
            {"net" in data && (
              <div className="bg-white border border-zinc-200 rounded-md p-5">
                <div className="text-xs uppercase tracking-widest text-zinc-500 mb-2">Net</div>
                <div
                  className={`font-mono-num text-2xl font-semibold ${
                    data.net >= 0 ? "text-[#059669]" : "text-[#DC2626]"
                  }`}
                  data-testid="report-net"
                >
                  {rupee(data.net)}
                </div>
              </div>
            )}
          </div>

          {data.collections && (
            <div className="bg-white border border-zinc-200 rounded-md overflow-hidden">
              <div className="px-5 py-3 border-b border-zinc-200 font-heading font-semibold">Collections</div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>User</TableHead>
                    <TableHead>Mode</TableHead>
                    <TableHead>Remarks</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.collections.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-zinc-500">
                        No data
                      </TableCell>
                    </TableRow>
                  )}
                  {data.collections.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-mono-num">{c.date.slice(0, 10)}</TableCell>
                      <TableCell>{c.user_name}</TableCell>
                      <TableCell>{c.payment_mode}</TableCell>
                      <TableCell className="text-zinc-600">{c.remarks || "—"}</TableCell>
                      <TableCell className="text-right font-mono-num">{rupee(c.amount)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {data.expenses && (
            <div className="bg-white border border-zinc-200 rounded-md overflow-hidden">
              <div className="px-5 py-3 border-b border-zinc-200 font-heading font-semibold">Expenses</div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.expenses.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center py-8 text-zinc-500">
                        No data
                      </TableCell>
                    </TableRow>
                  )}
                  {data.expenses.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell className="font-mono-num">{e.date.slice(0, 10)}</TableCell>
                      <TableCell>{e.category_name}</TableCell>
                      <TableCell className="text-zinc-600">{e.description || "—"}</TableCell>
                      <TableCell className="text-right font-mono-num text-[#DC2626]">{rupee(e.amount)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
