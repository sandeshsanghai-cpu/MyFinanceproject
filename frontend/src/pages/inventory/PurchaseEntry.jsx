import { useEffect, useState } from "react";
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
import { Plus, Trash2, PackagePlus } from "lucide-react";

export default function PurchaseEntry() {
  const [items, setItems] = useState([]);
  const [cats, setCats] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    date: todayISO(), invoice_no: "", vendor_id: "", category_id: "",
    product_name: "", unit: "pcs", price_per_unit: "", qty: "", remarks: "",
  });

  const load = async () => {
    const [{ data: mv }, { data: c }, { data: v }] = await Promise.all([
      API.get("/stock-movements", { params: { type: "in" } }),
      API.get("/product-categories"),
      API.get("/vendors"),
    ]);
    setItems(mv); setCats(c); setVendors(v);
  };
  useEffect(() => { load(); }, []);

  const submit = async () => {
    if (!form.vendor_id) { toast.error("Choose a vendor"); return; }
    if (!form.category_id) { toast.error("Choose a product category"); return; }
    if (!form.product_name.trim()) { toast.error("Product name is required"); return; }
    if (!form.qty || Number(form.qty) <= 0) { toast.error("Qty must be > 0"); return; }
    if (form.price_per_unit === "" || Number(form.price_per_unit) < 0) { toast.error("Enter a valid price"); return; }
    if (!form.invoice_no.trim()) { toast.error("Invoice number required"); return; }
    try {
      await API.post("/stock-in", {
        date: form.date,
        invoice_no: form.invoice_no.trim(),
        vendor_id: form.vendor_id,
        product_name: form.product_name.trim(),
        category_id: form.category_id,
        unit: form.unit || "pcs",
        price_per_unit: Number(form.price_per_unit),
        qty: Number(form.qty),
        remarks: form.remarks || "",
      });
      toast.success("Stock added");
      setOpen(false);
      setForm({ ...form, invoice_no: "", product_name: "", price_per_unit: "", qty: "", remarks: "" });
      load();
    } catch (e) { toast.error(formatApiError(e)); }
  };

  const remove = async (row) => {
    if (!window.confirm("Delete this stock entry? Stock will recalculate.")) return;
    try { await API.delete(`/stock-movements/${row.id}`); toast.success("Deleted"); load(); }
    catch (e) { toast.error(formatApiError(e)); }
  };

  const total = items.reduce((s, r) => s + (r.total || 0), 0);
  const totalQty = items.reduce((s, r) => s + (r.qty || 0), 0);

  const previewTotal = Number(form.price_per_unit || 0) * Number(form.qty || 0);

  return (
    <div className="p-6 md:p-8 max-w-[1600px]">
      <PageHeader
        title="Purchase Entry"
        subtitle="Record incoming stock and vendor invoices"
        actions={
          <Button data-testid="add-purchase-btn" onClick={() => setOpen(true)} className="bg-[#002FA7] hover:bg-[#002FA7]/90">
            <Plus className="w-4 h-4 mr-1" /> Add Products
          </Button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-white border border-zinc-200 rounded-md p-5">
          <div className="text-xs uppercase tracking-widest text-zinc-500 mb-1">Entries</div>
          <div className="font-mono-num text-2xl font-semibold text-zinc-950">{items.length}</div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-md p-5">
          <div className="text-xs uppercase tracking-widest text-zinc-500 mb-1">Total Qty</div>
          <div className="font-mono-num text-2xl font-semibold text-zinc-950">{totalQty}</div>
        </div>
        <div className="bg-white border border-zinc-200 rounded-md p-5">
          <div className="text-xs uppercase tracking-widest text-zinc-500 mb-1">Total Value</div>
          <div className="font-mono-num text-2xl font-semibold text-[#059669]">{rupee(total)}</div>
        </div>
      </div>

      <div className="bg-white border border-zinc-200 rounded-md overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Invoice</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Category</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="text-right">Rate</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="w-16 text-right"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && (
              <TableRow><TableCell colSpan={9} className="text-center py-16 text-zinc-500">No purchases yet.</TableCell></TableRow>
            )}
            {items.map((r) => (
              <TableRow key={r.id} data-testid={`purchase-row-${r.id}`}>
                <TableCell className="font-mono-num">{r.date.slice(0, 10)}</TableCell>
                <TableCell className="font-mono-num text-zinc-600">{r.invoice_no || "—"}</TableCell>
                <TableCell>{r.vendor_name}</TableCell>
                <TableCell className="font-medium">{r.product_name}</TableCell>
                <TableCell><span className="inline-flex px-2 py-0.5 rounded text-xs bg-zinc-100 text-zinc-700">{r.category_name}</span></TableCell>
                <TableCell className="text-right font-mono-num">{r.qty} {r.unit || "pcs"}</TableCell>
                <TableCell className="text-right font-mono-num">{rupee(r.price_per_unit)}</TableCell>
                <TableCell className="text-right font-mono-num font-medium">{rupee(r.total)}</TableCell>
                <TableCell className="text-right">
                  <button onClick={() => remove(r)} className="p-1.5 rounded text-zinc-500 hover:text-[#DC2626] hover:bg-zinc-100 transition-colors" data-testid={`delete-purchase-${r.id}`}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-white max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading flex items-center gap-2">
              <PackagePlus className="w-4 h-4 text-[#002FA7]" /> Add Products
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Date</Label>
              <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} data-testid="purchase-date-input" />
            </div>
            <div>
              <Label>Invoice No</Label>
              <Input value={form.invoice_no} onChange={(e) => setForm({ ...form, invoice_no: e.target.value })} placeholder="INV-2026-045" data-testid="purchase-invoice-input" />
            </div>
            <div>
              <Label>Vendor</Label>
              <Select value={form.vendor_id} onValueChange={(v) => setForm({ ...form, vendor_id: v })}>
                <SelectTrigger data-testid="purchase-vendor-select"><SelectValue placeholder="Select vendor" /></SelectTrigger>
                <SelectContent className="bg-white">
                  {vendors.map((v) => (<SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Category</Label>
              <Select value={form.category_id} onValueChange={(v) => setForm({ ...form, category_id: v })}>
                <SelectTrigger data-testid="purchase-category-select"><SelectValue placeholder="Select category" /></SelectTrigger>
                <SelectContent className="bg-white">
                  {cats.filter((c) => c.status === "active").map((c) => (<SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label>Product Name</Label>
              <Input value={form.product_name} onChange={(e) => setForm({ ...form, product_name: e.target.value })} placeholder="e.g. TP-Link Router C6" data-testid="purchase-product-input" />
              <div className="text-xs text-zinc-500 mt-1">New products are created automatically the first time they're purchased.</div>
            </div>
            <div>
              <Label>Qty</Label>
              <Input type="number" min="0" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} data-testid="purchase-qty-input" />
            </div>
            <div>
              <Label>Price / unit (₹)</Label>
              <Input type="number" min="0" step="0.01" value={form.price_per_unit} onChange={(e) => setForm({ ...form, price_per_unit: e.target.value })} data-testid="purchase-price-input" />
            </div>
            <div>
              <Label>Unit</Label>
              <Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="pcs / m / kg" />
            </div>
            <div>
              <Label>Total (auto)</Label>
              <Input readOnly value={rupee(previewTotal)} className="bg-zinc-50 font-mono-num" data-testid="purchase-total-preview" />
            </div>
            <div className="col-span-2">
              <Label>Remarks</Label>
              <Input value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} placeholder="Optional" data-testid="purchase-remarks-input" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={submit} className="bg-[#002FA7] hover:bg-[#002FA7]/90" data-testid="save-purchase-btn">Save Purchase</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
