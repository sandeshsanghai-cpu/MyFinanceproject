import { useEffect, useState, useCallback } from "react";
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
import { Printer, Save, MessageCircle, Loader2 } from "lucide-react";

const DENOMINATIONS = [500, 200, 100, 50, 20, 10];

export default function DailySheet() {
  const [date, setDate] = useState(todayISO());
  const [data, setData] = useState(null);
  const [counts, setCounts] = useState({});
  const [saving, setSaving] = useState(false);
  const [waOpen, setWaOpen] = useState(false);
  const [waNumber, setWaNumber] = useState("");
  const [waPreview, setWaPreview] = useState("");
  const [waSending, setWaSending] = useState(false);

  const load = useCallback(async () => {
    const { data } = await API.get("/daily-sheet", { params: { date } });
    setData(data);
    const c = {};
    for (const d of DENOMINATIONS) c[d] = Number(data.denominations?.[d] || 0);
    setCounts(c);
  }, [date]);

  useEffect(() => { load(); }, [load]);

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
      if (data.sent) {
        toast.success("WhatsApp message sent");
      } else {
        toast.message(data.reason || "Preview only (credentials not set)");
      }
    } catch (e) {
      toast.error(formatApiError(e));
    } finally {
      setWaSending(false);
    }
  };

  const denomTotal = DENOMINATIONS.reduce((s, d) => s + d * (Number(counts[d]) || 0), 0);

  if (!data) {
    return (
      <div className="p-8 grid place-items-center min-h-[60vh]">
        <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  const net = data.total_collection - data.total_expense;

  return (
    <div className="p-6 md:p-8 max-w-[1200px]">
      <div className="print:hidden">
        <PageHeader
          title="Daily Collection Sheet"
          subtitle="Printable A4 summary with mode / category breakdown and cash denominations"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-44" data-testid="sheet-date-input" />
              <Button variant="outline" onClick={() => setWaOpen(true)} data-testid="whatsapp-share-btn">
                <MessageCircle className="w-4 h-4 mr-1" /> WhatsApp
              </Button>
              <Button variant="outline" onClick={saveDenom} disabled={saving} data-testid="save-denom-btn">
                <Save className="w-4 h-4 mr-1" /> Save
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
        <div className="flex items-start justify-between border-b border-zinc-300 pb-4 mb-6">
          <div>
            <div className="font-heading text-2xl font-semibold text-zinc-950">Daily Collection Sheet</div>
            <div className="text-sm text-zinc-500 mt-1">
              {new Date(date).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </div>
          </div>
          <div className="text-right text-sm">
            <div className="text-zinc-500">User</div>
            <div className="font-medium text-zinc-950">{data.user.name}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
          {/* Collections */}
          <div>
            <div className="font-heading font-semibold text-zinc-950 mb-3 flex items-center justify-between">
              <span>Collections</span>
              <span className="font-mono-num text-[#059669]" data-testid="sheet-total-collection">
                {rupee(data.total_collection)}
              </span>
            </div>
            <div className="border border-zinc-200 rounded-md overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-zinc-50 text-zinc-500 uppercase text-xs tracking-wider">
                  <tr>
                    <th className="text-left px-3 py-2">Mode</th>
                    <th className="text-right px-3 py-2">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.keys(data.mode_wise).length === 0 && (
                    <tr>
                      <td colSpan={2} className="px-3 py-4 text-center text-zinc-400">
                        No collections
                      </td>
                    </tr>
                  )}
                  {Object.entries(data.mode_wise).map(([k, v]) => (
                    <tr key={k} className="border-t border-zinc-200">
                      <td className="px-3 py-2">{k}</td>
                      <td className="px-3 py-2 text-right font-mono-num">{rupee(v)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-zinc-300 bg-zinc-50">
                    <td className="px-3 py-2 font-semibold">Total</td>
                    <td className="px-3 py-2 text-right font-mono-num font-semibold">
                      {rupee(data.total_collection)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Expenses */}
          <div>
            <div className="font-heading font-semibold text-zinc-950 mb-3 flex items-center justify-between">
              <span>Expenses</span>
              <span className="font-mono-num text-[#DC2626]" data-testid="sheet-total-expense">
                {rupee(data.total_expense)}
              </span>
            </div>
            <div className="border border-zinc-200 rounded-md overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-zinc-50 text-zinc-500 uppercase text-xs tracking-wider">
                  <tr>
                    <th className="text-left px-3 py-2">Category</th>
                    <th className="text-right px-3 py-2">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.keys(data.category_wise).length === 0 && (
                    <tr>
                      <td colSpan={2} className="px-3 py-4 text-center text-zinc-400">
                        No expenses
                      </td>
                    </tr>
                  )}
                  {Object.entries(data.category_wise).map(([k, v]) => (
                    <tr key={k} className="border-t border-zinc-200">
                      <td className="px-3 py-2">{k}</td>
                      <td className="px-3 py-2 text-right font-mono-num">{rupee(v)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-zinc-300 bg-zinc-50">
                    <td className="px-3 py-2 font-semibold">Total</td>
                    <td className="px-3 py-2 text-right font-mono-num font-semibold">
                      {rupee(data.total_expense)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>

        {/* Net */}
        <div className="border-2 border-zinc-950 rounded-md p-4 mb-8 flex items-center justify-between">
          <div className="font-heading font-semibold text-lg text-zinc-950">Net Balance</div>
          <div
            className={`font-mono-num text-2xl font-semibold ${net >= 0 ? "text-[#059669]" : "text-[#DC2626]"}`}
            data-testid="sheet-net"
          >
            {rupee(net)}
          </div>
        </div>

        {/* Denominations */}
        <div>
          <div className="font-heading font-semibold text-zinc-950 mb-3">Currency Denomination</div>
          <div className="border border-zinc-200 rounded-md overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-zinc-50 text-zinc-500 uppercase text-xs tracking-wider">
                <tr>
                  <th className="text-left px-3 py-2">Denomination</th>
                  <th className="text-center px-3 py-2 w-32">Count</th>
                  <th className="text-right px-3 py-2">Total</th>
                </tr>
              </thead>
              <tbody>
                {DENOMINATIONS.map((d) => (
                  <tr key={d} className="border-t border-zinc-200">
                    <td className="px-3 py-2 font-mono-num">₹ {d}</td>
                    <td className="px-3 py-2 text-center">
                      <div className="print:hidden">
                        <Input
                          type="number"
                          min="0"
                          value={counts[d] ?? 0}
                          onChange={(e) => setCounts({ ...counts, [d]: e.target.value })}
                          className="w-24 mx-auto text-center h-8"
                          data-testid={`denom-input-${d}`}
                        />
                      </div>
                      <span className="hidden print:inline font-mono-num">{counts[d] ?? 0}</span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono-num">
                      {rupee(d * (Number(counts[d]) || 0))}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-zinc-300 bg-zinc-50">
                  <td className="px-3 py-2 font-semibold" colSpan={2}>
                    Cash Total
                  </td>
                  <td className="px-3 py-2 text-right font-mono-num font-semibold" data-testid="denom-total">
                    {rupee(denomTotal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="mt-4 text-xs text-zinc-500 print:hidden">
            Tip: denominations are auto-saved per date and user.
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-zinc-200 grid grid-cols-2 gap-6 text-sm text-zinc-500">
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
