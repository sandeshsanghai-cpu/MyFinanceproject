import { useEffect, useMemo, useState } from "react";
import { API, todayISO, formatApiError } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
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
import { Plus, Trash2, PackageMinus, ShieldCheck } from "lucide-react";

export default function StockReturn() {
  const [items, setItems] = useState([]);
  const [cats, setCats] = useState([]);
  const [products, setProducts] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    date: todayISO(), category_id: "", product_id: "", qty: "",
    reason: "", in_warranty: false, remarks: "",
  });

  const load = async () => {
    const [{ data: mv }, { data: c }, { data: p }] = await Promise.all([
      API.get("/stock-movements", { params: { type: "return" } }),
      API.get("/product-categories"),
      API.get("/products"),
    ]);
    setItems(mv); setCats(c); setProducts(p);
  };
  useEffect(() => { load(); }, []);

  const filteredProducts = useMemo(
    () => form.category_id ? products.filter((p) => p.category_id === form.category_id) : products,
    [products, form.category_id]
  );

  const submit = async () => {
    if (!form.product_id) { toast.error("Select a product"); return; }
    if (!form.qty || Number(form.qty) <= 0) { toast.error("Qty must be > 0"); return; }
    if (!form.reason.trim()) { toast.error("Reason for return is required"); return; }
    try {
      await API.post("/stock-return", {
        date: form.date,
        product_id: form.product_id,
        qty: Number(form.qty),
        reason: form.reason.trim(),
        in_warranty: !!form.in_warranty,
        remarks: form.remarks || "",
      });
      toast.success("Return recorded");
      setOpen(false);
      setForm({ ...form, product_id: "", qty: "", reason: "", in_warranty: false, remarks: "" });
      load();
    } catch (e) { toast.error(formatApiError(e)); }
  };

  const remove = async (row) => {
    if (!window.confirm("Delete this return entry?")) return;
    try { await API.delete(`/stock-movements/${row.id}`); toast.success("Deleted"); load(); }
    catch (e) { toast.error(formatApiError(e)); }
  };

  return (
    <div className="p-6 md:p-8 max-w-[1600px]">
      <PageHeader
        title="Stock Return"
        subtitle="Send defective or unused stock back to the vendor"
        actions={
          <Button data-testid="add-return-btn" onClick={() => setOpen(true)} className="bg-[#002FA7] hover:bg-[#002FA7]/90">
            <Plus className="w-4 h-4 mr-1" /> New Return
          </Button>
        }
      />

      <div className="bg-white border border-zinc-200 rounded-md overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Product</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>Warranty</TableHead>
              <TableHead>Remarks</TableHead>
              <TableHead className="w-16 text-right"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && (
              <TableRow><TableCell colSpan={8} className="text-center py-16 text-zinc-500">No returns yet.</TableCell></TableRow>
            )}
            {items.map((r) => (
              <TableRow key={r.id} data-testid={`return-row-${r.id}`}>
                <TableCell className="font-mono-num">{r.date.slice(0, 10)}</TableCell>
                <TableCell><span className="inline-flex px-2 py-0.5 rounded text-xs bg-zinc-100 text-zinc-700">{r.category_name}</span></TableCell>
                <TableCell className="font-medium">{r.product_name}</TableCell>
                <TableCell className="text-right font-mono-num text-[#DC2626]">{r.qty}</TableCell>
                <TableCell className="text-zinc-700">{r.reason}</TableCell>
                <TableCell>
                  {r.in_warranty ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs bg-[#10B981]/10 text-[#059669]">
                      <ShieldCheck className="w-3 h-3" /> In warranty
                    </span>
                  ) : <span className="text-zinc-500 text-xs">Out of warranty</span>}
                </TableCell>
                <TableCell className="text-zinc-600 max-w-[240px] truncate">{r.remarks || "—"}</TableCell>
                <TableCell className="text-right">
                  <button onClick={() => remove(r)} className="p-1.5 rounded text-zinc-500 hover:text-[#DC2626] hover:bg-zinc-100 transition-colors" data-testid={`delete-return-${r.id}`}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-white max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <PackageMinus className="w-4 h-4 text-[#DC2626]" /> Return Stock
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Date</Label>
              <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} data-testid="return-date-input" />
            </div>
            <div>
              <Label>Category</Label>
              <Select value={form.category_id} onValueChange={(v) => setForm({ ...form, category_id: v, product_id: "" })}>
                <SelectTrigger data-testid="return-category-select"><SelectValue placeholder="Category" /></SelectTrigger>
                <SelectContent className="bg-white">
                  {cats.map((c) => (<SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label>Product</Label>
              <Select value={form.product_id} onValueChange={(v) => setForm({ ...form, product_id: v })}>
                <SelectTrigger data-testid="return-product-select"><SelectValue placeholder="Choose product" /></SelectTrigger>
                <SelectContent className="bg-white max-h-72">
                  {filteredProducts.map((p) => (<SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Qty</Label>
              <Input type="number" min="0" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} data-testid="return-qty-input" />
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <Label>In warranty</Label>
                <div className="text-xs text-zinc-500">Vendor should replace under warranty terms</div>
              </div>
              <Switch checked={!!form.in_warranty} onCheckedChange={(v) => setForm({ ...form, in_warranty: v })} data-testid="return-warranty-toggle" />
            </div>
            <div className="col-span-2">
              <Label>Reason *</Label>
              <Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Defective / Wrong item / Excess" data-testid="return-reason-input" />
            </div>
            <div className="col-span-2">
              <Label>Remarks</Label>
              <Textarea rows={2} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} placeholder="Additional notes" data-testid="return-remarks-input" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={submit} className="bg-[#002FA7] hover:bg-[#002FA7]/90" data-testid="save-return-btn">Save Return</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
