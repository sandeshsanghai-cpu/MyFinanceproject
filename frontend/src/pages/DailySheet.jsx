import { useEffect, useState, useCallback, useMemo, Fragment } from "react";
import { API, rupee, todayISO, formatApiError } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Printer, Save, MessageCircle, Loader2, CheckCircle2, AlertTriangle, TrendingUp, Download } from "lucide-react";

const DENOMINATIONS = [500, 200, 100, 50, 20, 10];
const CASH_MODE = "Cash";
const OTHER_MODES = ["UPI", "Bank Transfer", "Card"];

export default function DailySheet() {
  const [date, setDate] = useState(todayISO());
  const [data, setData] = useState(null);
  const [counts, setCounts] = useState({});
  const [saving, setSaving] = useState(false);
  const [waOpen, setWaOpen] = useState(false);
  const [waNumber, setWaNumber] = useState("");
  const [waPreview, setWaPreview] = useState("");
  const [waSending, setWaSending] = useState(false);
  const [bp, setBp] = useState(null);

  const load = useCallback(async () => {
    const { data } = await API.get("/daily-sheet", { params: { date } });
    setData(data);
    const c = {};
    for (const d of DENOMINATIONS) c[d] = Number(data.denominations?.[d] || 0);
    setCounts(c);
  }, [date]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    API.get("/business-profile").then((r) => setBp(r.data)).catch(() => {});
  }, []);

  const saveDenom = async () => {
    setSaving(true);
    try {
      await API.post("/daily-sheet/denominations", { date, counts });
      toast.success("Denominations saved");
      load();
    } catch (e) {
      toast.error(formatApiError(e));
    } finally {
      setSaving(false);
    }
  };

  const share = async () => {
    setWaSending(true);
    try {
      const { data } = await API.post("/whatsapp/share-daily", { date, to_number: waNumber });
      setWaPreview(data.preview || "");
      if (data.sent) toast.success("WhatsApp message sent");
      else toast.message(data.reason || "Preview only (credentials not set)");
    } catch (e) {
      toast.error(formatApiError(e));
    } finally {
      setWaSending(false);
    }
  };

  const downloadPdf = async () => {
    try {
      const resp = await API.get("/daily-sheet/pdf", { params: { date }, responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([resp.data]));
      const a = document.createElement("a");
      a.href = url;
      a.download = `daily_sheet_${date}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success("PDF downloaded");
    } catch (e) {
      toast.error(formatApiError(e));
    }
  };

  const denomTotal = useMemo(
    () => DENOMINATIONS.reduce((s, d) => s + d * (Number(counts[d]) || 0), 0),
    [counts]
  );

  // Category-wise expenses with entries grouped
  const expenseGroups = useMemo(() => {
    if (!data) return [];
    const groups = {};
    for (const e of data.expenses || []) {
      const key = e.category_name || "Uncategorized";
      if (!groups[key]) groups[key] = { name: key, items: [], total: 0 };
      groups[key].items.push(e);
      groups[key].total += e.amount;
    }
    return Object.values(groups).sort((a, b) => b.total - a.total);
  }, [data]);

  if (!data) {
    return (
      <div className="p-8 grid place-items-center min-h-[60vh]">
        <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  const cashCollection = data.mode_wise?.[CASH_MODE] || 0;
  const cashExpense = data.cash_expense || 0;
  const otherTotals = OTHER_MODES.reduce((acc, m) => {
    acc[m] = data.mode_wise?.[m] || 0;
    return acc;
  }, {});
  const otherTotalSum = Object.values(otherTotals).reduce((s, v) => s + v, 0);
  const totalCollection = data.total_collection;
  const totalExpense = data.total_expense;
  const netBalance = totalCollection - totalExpense;
  // Expected cash-in-hand = Cash collections − Cash-paid expenses only
  const expectedCash = cashCollection - cashExpense;
  const diff = denomTotal - expectedCash;
  let diffStatus = "correct";
  if (diff > 0.001) diffStatus = "excess";
  else if (diff < -0.001) diffStatus = "short";

  const diffToneCls =
    diffStatus === "correct"
      ? "bg-[#10B981]/10 text-[#059669] border-[#10B981]/30"
      : diffStatus === "excess"
      ? "bg-[#F59E0B]/10 text-[#B45309] border-[#F59E0B]/30"
      : "bg-[#EF4444]/10 text-[#DC2626] border-[#EF4444]/30";

  return (
    <div className="p-6 md:p-8 max-w-[1200px] print-outer">
      <div className="print:hidden">
        <PageHeader
          title="Daily Collection Sheet"
          subtitle="Full statement with customer entries, expenses and cash reconciliation"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-44" data-testid="sheet-date-input" />
              <Button variant="outline" onClick={() => setWaOpen(true)} data-testid="whatsapp-share-btn">
                <MessageCircle className="w-4 h-4 mr-1" /> WhatsApp
              </Button>
              <Button variant="outline" onClick={saveDenom} disabled={saving} data-testid="save-denom-btn">
                <Save className="w-4 h-4 mr-1" /> Save
              </Button>
              <Button variant="outline" onClick={downloadPdf} data-testid="sheet-pdf-btn">
                <Download className="w-4 h-4 mr-1" /> PDF
              </Button>
              <Button onClick={() => window.print()} className="bg-[#002FA7] hover:bg-[#002FA7]/90" data-testid="print-sheet-btn">
                <Printer className="w-4 h-4 mr-1" /> Print
              </Button>
            </div>
          }
        />
      </div>

      {/* Printable A4 Sheet */}
      <div className="print-sheet bg-white border border-zinc-200 rounded-md p-8 max-w-[210mm] mx-auto">
        {/* Header */}
        <div className="flex items-start justify-between border-b-2 border-zinc-950 pb-4 mb-6 gap-4">
          <div className="flex items-start gap-4 min-w-0">
            {bp?.logo_data_url && (
              <img
                src={bp.logo_data_url}
                alt="logo"
                className="w-14 h-14 object-contain rounded"
                data-testid="sheet-logo"
              />
            )}
            <div className="min-w-0">
              <div className="font-heading text-xl md:text-2xl font-semibold text-zinc-950 truncate" data-testid="sheet-business-name">
                {bp?.name || "Daily Collection Sheet"}
              </div>
              {bp?.address && (
                <div className="text-xs text-zinc-500 mt-0.5 whitespace-pre-line">{bp.address}</div>
              )}
              {(bp?.phone || bp?.email) && (
                <div className="text-xs text-zinc-500 mt-0.5">
                  {[bp?.phone, bp?.email].filter(Boolean).join("  •  ")}
                </div>
              )}
              <div className="text-sm text-zinc-500 mt-2">
                Daily Collection Sheet · {new Date(date).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              </div>
            </div>
          </div>
          <div className="text-right text-sm shrink-0">
            <div className="text-zinc-500">Prepared by</div>
            <div className="font-medium text-zinc-950">{data.user.name}</div>
          </div>
        </div>

        {/* Section: Collections */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <div className="font-heading font-semibold text-zinc-950">Collections</div>
            <div className="text-xs text-zinc-500">{(data.collections || []).length} entries</div>
          </div>
          <div className="border border-zinc-200 rounded-md overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-zinc-50 text-zinc-500 uppercase text-xs tracking-wider">
                <tr>
                  <th className="text-left px-3 py-2 w-8">#</th>
                  <th className="text-left px-3 py-2">Customer / Party</th>
                  <th className="text-left px-3 py-2 w-28">Invoice Date</th>
                  <th className="text-left px-3 py-2 w-28">Mode</th>
                  <th className="text-left px-3 py-2">Remarks</th>
                  <th className="text-right px-3 py-2 w-28">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(data.collections || []).length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-zinc-400">
                      No collections recorded
                    </td>
                  </tr>
                )}
                {(data.collections || []).map((c, i) => (
                  <tr key={c.id} className="border-t border-zinc-200">
                    <td className="px-3 py-2 text-zinc-500 font-mono-num">{i + 1}</td>
                    <td className="px-3 py-2 font-medium text-zinc-950">{c.customer_name || "—"}</td>
                    <td className="px-3 py-2 font-mono-num text-zinc-600">
                      {(c.invoice_date || c.date).slice(0, 10)}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-xs ${
                          c.payment_mode === "Cash"
                            ? "bg-[#10B981]/10 text-[#059669]"
                            : "bg-zinc-100 text-zinc-700"
                        }`}
                      >
                        {c.payment_mode}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-zinc-600 text-xs">{c.remarks || "—"}</td>
                    <td className="px-3 py-2 text-right font-mono-num">{rupee(c.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-zinc-300 bg-zinc-50">
                  <td className="px-3 py-2 font-semibold" colSpan={5}>
                    Total Collection
                  </td>
                  <td className="px-3 py-2 text-right font-mono-num font-semibold" data-testid="sheet-total-collection">
                    {rupee(totalCollection)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Mode-wise summary strip */}
          <div className="grid grid-cols-4 gap-2 mt-3 text-xs">
            <div className="border border-[#10B981]/30 bg-[#10B981]/5 rounded-md p-2">
              <div className="text-zinc-500 uppercase tracking-wider text-[10px]">Cash</div>
              <div className="font-mono-num font-semibold text-[#059669]" data-testid="sheet-cash-collection">
                {rupee(cashCollection)}
              </div>
            </div>
            {OTHER_MODES.map((m) => (
              <div key={m} className="border border-zinc-200 rounded-md p-2 bg-zinc-50/50">
                <div className="text-zinc-500 uppercase tracking-wider text-[10px]">{m}</div>
                <div className="font-mono-num font-semibold text-zinc-950" data-testid={`sheet-mode-${m.replace(/\s/g, "-").toLowerCase()}`}>
                  {rupee(otherTotals[m])}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Section: Expenses grouped by category */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <div className="font-heading font-semibold text-zinc-950">Expenses (Category-wise)</div>
            <div className="text-xs text-zinc-500">{(data.expenses || []).length} entries</div>
          </div>
          <div className="border border-zinc-200 rounded-md overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-zinc-50 text-zinc-500 uppercase text-xs tracking-wider">
                <tr>
                  <th className="text-left px-3 py-2">Category / Description</th>
                  <th className="text-right px-3 py-2 w-28">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(data.expenses || []).length === 0 && (
                  <tr>
                    <td colSpan={2} className="px-3 py-6 text-center text-zinc-400">
                      No expenses recorded
                    </td>
                  </tr>
                )}
                {expenseGroups.map((g, gi) => (
                  <Fragment key={`g-${gi}`}>
                    <tr className="border-t border-zinc-200 bg-[#EF4444]/5">
                      <td className="px-3 py-2 font-semibold text-[#DC2626]">
                        {g.items[0]?.category_name || "Uncategorized"}
                      </td>
                      <td className="px-3 py-2 text-right font-mono-num font-semibold text-[#DC2626]">
                        {rupee(g.total)}
                      </td>
                    </tr>
                    {g.items.map((e) => (
                      <tr key={e.id} className="border-t border-zinc-100">
                        <td className="px-3 py-1.5 pl-8 text-zinc-600 text-xs">
                          {e.description || <span className="italic text-zinc-400">no remark</span>}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono-num text-xs text-zinc-700">
                          {rupee(e.amount)}
                        </td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-zinc-300 bg-zinc-50">
                  <td className="px-3 py-2 font-semibold">Total Expenses</td>
                  <td className="px-3 py-2 text-right font-mono-num font-semibold text-[#DC2626]" data-testid="sheet-total-expense">
                    {rupee(totalExpense)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Section: Net Position */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-6">
          <div className="border border-zinc-200 rounded-md p-4">
            <div className="text-xs uppercase tracking-wider text-zinc-500">Overall Net</div>
            <div className="text-xs text-zinc-500 mt-0.5">Total Collection − Total Expenses</div>
            <div
              className={`font-mono-num text-2xl font-semibold mt-2 ${
                netBalance >= 0 ? "text-[#059669]" : "text-[#DC2626]"
              }`}
              data-testid="sheet-net"
            >
              {rupee(netBalance)}
            </div>
          </div>
          <div className="border-2 border-zinc-950 rounded-md p-4 bg-zinc-50/50">
            <div className="text-xs uppercase tracking-wider text-zinc-500">Expected Cash in Hand</div>
            <div className="text-xs text-zinc-500 mt-0.5 font-mono-num">
              {rupee(cashCollection)} − {rupee(totalExpense)}
            </div>
            <div className="font-mono-num text-2xl font-semibold mt-2 text-zinc-950" data-testid="sheet-expected-cash">
              {rupee(expectedCash)}
            </div>
          </div>
        </div>

        {/* Section: Denominations (left) + Reconciliation (right) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          {/* Denominations — left */}
          <div>
            <div className="font-heading font-semibold text-zinc-950 mb-2">Cash Denomination</div>
            <div className="border border-zinc-200 rounded-md overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-zinc-50 text-zinc-500 uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="text-left px-2 py-1.5">Denom</th>
                    <th className="text-center px-2 py-1.5 w-20">Count</th>
                    <th className="text-right px-2 py-1.5">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {DENOMINATIONS.map((d) => (
                    <tr key={d} className="border-t border-zinc-200">
                      <td className="px-2 py-1.5 font-mono-num">₹ {d}</td>
                      <td className="px-2 py-1 text-center">
                        <div className="print:hidden">
                          <Input
                            type="number"
                            min="0"
                            value={counts[d] ?? 0}
                            onChange={(e) => setCounts({ ...counts, [d]: e.target.value })}
                            className="w-16 mx-auto text-center h-7 text-sm"
                            data-testid={`denom-input-${d}`}
                          />
                        </div>
                        <span className="hidden print:inline font-mono-num">{counts[d] ?? 0}</span>
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono-num text-xs">
                        {rupee(d * (Number(counts[d]) || 0))}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-zinc-300 bg-zinc-50">
                    <td className="px-2 py-1.5 font-semibold text-xs" colSpan={2}>
                      Denom Total
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono-num font-semibold text-sm" data-testid="denom-total">
                      {rupee(denomTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Reconciliation card — right */}
          <div>
            <div className="font-heading font-semibold text-zinc-950 mb-2">Cash Reconciliation</div>
            <div className={`border rounded-md p-4 ${diffToneCls}`} data-testid="reconciliation-card">
              <div className="flex items-center gap-2 mb-3">
                {diffStatus === "correct" ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : diffStatus === "excess" ? (
                  <TrendingUp className="w-4 h-4" />
                ) : (
                  <AlertTriangle className="w-4 h-4" />
                )}
                <div className="font-heading font-semibold uppercase text-xs tracking-widest">Status</div>
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-current/70 text-xs uppercase tracking-wider">Expected</span>
                  <span className="font-mono-num font-semibold">{rupee(expectedCash)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-current/70 text-xs uppercase tracking-wider">Counted</span>
                  <span className="font-mono-num font-semibold">{rupee(denomTotal)}</span>
                </div>
                <div className="flex items-center justify-between border-t border-current/20 pt-2">
                  <span className="text-current/70 text-xs uppercase tracking-wider">Difference</span>
                  <span className="font-mono-num font-semibold" data-testid="reconciliation-diff">
                    {diff > 0 ? "+" : ""}
                    {rupee(Math.abs(diff) < 0.005 ? 0 : diff)}
                  </span>
                </div>
              </div>
              <div
                className="mt-4 text-sm font-semibold uppercase tracking-widest text-center py-2 border border-current/30 rounded"
                data-testid="reconciliation-status"
              >
                {diffStatus === "correct" && "✓ Tallied — Cash matches"}
                {diffStatus === "excess" && `▲ Excess by ${rupee(diff)}`}
                {diffStatus === "short" && `▼ Short by ${rupee(Math.abs(diff))}`}
              </div>
              <div className="mt-3 text-xs text-current/60 font-mono-num">
                Cash Coll ({rupee(cashCollection)}) − Cash Exp ({rupee(cashExpense)})
              </div>
            </div>
          </div>
        </div>

        {/* Section: Other-mode collected amounts (separately) */}
        <div className="mb-6">
          <div className="font-heading font-semibold text-zinc-950 mb-2">Non-Cash Collections</div>
          <div className="grid grid-cols-3 gap-3">
            {OTHER_MODES.map((m) => (
              <div key={m} className="border border-zinc-200 rounded-md p-3">
                <div className="text-xs uppercase tracking-wider text-zinc-500">{m}</div>
                <div className="font-mono-num text-lg font-semibold text-zinc-950 mt-1">
                  {rupee(otherTotals[m])}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-zinc-200 pt-3 text-sm">
            <span className="text-zinc-500">Non-Cash Total</span>
            <span className="font-mono-num font-semibold" data-testid="sheet-other-total">
              {rupee(otherTotalSum)}
            </span>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-zinc-200 grid grid-cols-2 gap-6 text-sm text-zinc-500 print-signature">
          <div>
            <div className="border-t border-zinc-400 pt-2 mt-16">Prepared by</div>
          </div>
          <div>
            <div className="border-t border-zinc-400 pt-2 mt-16">Verified by</div>
          </div>
        </div>
      </div>

      <Dialog open={waOpen} onOpenChange={setWaOpen}>
        <DialogContent className="bg-white">
          <DialogHeader>
            <DialogTitle className="font-heading">Share Daily Report on WhatsApp</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Recipient Number (with country code)</Label>
              <Input
                value={waNumber}
                onChange={(e) => setWaNumber(e.target.value)}
                placeholder="+91XXXXXXXXXX"
                data-testid="whatsapp-number-input"
              />
            </div>
            {waPreview && (
              <div className="bg-zinc-50 border border-zinc-200 rounded-md p-3 text-xs whitespace-pre-wrap font-mono-num max-h-56 overflow-auto">
                {waPreview}
              </div>
            )}
            <div className="text-xs text-zinc-500">
              Uses Meta WhatsApp Cloud API. If credentials aren't configured in <span className="font-mono-num">.env</span>, a preview is returned only.
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWaOpen(false)}>Close</Button>
            <Button
              onClick={share}
              disabled={waSending || !waNumber}
              className="bg-[#002FA7] hover:bg-[#002FA7]/90"
              data-testid="whatsapp-send-btn"
            >
              {waSending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Send"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
