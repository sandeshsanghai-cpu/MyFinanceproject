import { useEffect, useMemo, useState } from "react";
import { API, todayISO, formatApiError } from "@/lib/api";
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
import { Plus, Trash2, PackageCheck, User, MapPin } from "lucide-react";

export default function ProductUsage() {
  const [items, setItems] = useState([]);
  const [cats, setCats] = useState([]);
  const [products, setProducts] = useState([]);
  const [users, setUsers] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    date: todayISO(), category_id: "", product_id: "", qty: "",
    serial_no: "", used_for: "user", assigned_user_id: "", field_location: "", remarks: "",
  });

  const load = async () => {
    const [{ data: mv }, { data: c }, { data: p }] = await Promise.all([
      API.get("/stock-movements", { params: { type: "usage" } }),
      API.get("/product-categories"),
      API.get("/products"),
    ]);
    setItems(mv); setCats(c); setProducts(p);
    // users load conditionally (admin+)
    try {
      const { data: u } = await API.get("/users");
      setUsers(u);
    } catch { setUsers([]); }
  };
  useEffect(() => { load(); }, []);

  const filteredProducts = useMemo(
    () => form.category_id ? products.filter((p) => p.category_id === form.category_id) : products,
    [products, form.category_id]
  );

  const chosenProduct = products.find((p) => p.id === form.product_id);

  const submit = async () => {
    if (!form.product_id) { toast.error("Select a product"); return; }
    if (!form.qty || Number(form.qty) <= 0) { toast.error("Qty must be > 0"); return; }
    if (form.used_for === "user" && !form.assigned_user_id) { toast.error("Select the user"); return; }
    if (form.used_for === "field" && !form.field_location.trim()) { toast.error("Field location required"); return; }
    try {
      await API.post("/stock-usage", {
        date: form.date,
        product_id: form.product_id,
        qty: Number(form.qty),
        serial_no: form.serial_no || "",
        used_for: form.used_for,
        assigned_user_id: form.used_for === "user" ? form.assigned_user_id : null,
        field_location: form.used_for === "field" ? form.field_location : "",
        remarks: form.remarks || "",
      });
      toast.success("Usage recorded");
      setOpen(false);
      setForm({ ...form, product_id: "", qty: "", serial_no: "", assigned_user_id: "", field_location: "", remarks: "" });
      load();
    } catch (e) { toast.error(formatApiError(e)); }
  };

  const remove = async (row) => {
    if (!window.confirm("Delete this usage record?")) return;
    try { await API.delete(`/stock-movements/${row.id}`); toast.success("Deleted"); load(); }
    catch (e) { toast.error(formatApiError(e)); }
  };

  return (
    <div className="p-6 md:p-8 max-w-[1600px]">
      <PageHeader
        title="Product Usage"
        subtitle="Assign products to users or log them against a field deployment"
        actions={
          <Button data-testid="add-usage-btn" onClick={() => setOpen(true)} className="bg-[#002FA7] hover:bg-[#002FA7]/90">
            <Plus className="w-4 h-4 mr-1" /> New Usage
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
              <TableHead>Serial / MAC</TableHead>
              <TableHead>Used for</TableHead>
              <TableHead>Remarks</TableHead>
              <TableHead className="w-16 text-right"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && (
              <TableRow><TableCell colSpan={8} className="text-center py-16 text-zinc-500">No usage recorded yet.</TableCell></TableRow>
            )}
            {items.map((r) => (
              <TableRow key={r.id} data-testid={`usage-row-${r.id}`}>
                <TableCell className="font-mono-num">{r.date.slice(0, 10)}</TableCell>
                <TableCell><span className="inline-flex px-2 py-0.5 rounded text-xs bg-zinc-100 text-zinc-700">{r.category_name}</span></TableCell>
                <TableCell className="font-medium">{r.product_name}</TableCell>
                <TableCell className="text-right font-mono-num">{r.qty}</TableCell>
                <TableCell className="font-mono-num text-xs text-zinc-600">{r.serial_no || "—"}</TableCell>
                <TableCell>
                  {r.used_for === "user" ? (
                    <span className="inline-flex items-center gap-1 text-sm"><User className="w-3 h-3 text-[#002FA7]" /> {r.assigned_user_name || "—"}</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-sm"><MapPin className="w-3 h-3 text-[#059669]" /> {r.field_location || "Field"}</span>
                  )}
                </TableCell>
                <TableCell className="text-zinc-600 max-w-[240px] truncate">{r.remarks || "—"}</TableCell>
                <TableCell className="text-right">
                  <button onClick={() => remove(r)} className="p-1.5 rounded text-zinc-500 hover:text-[#DC2626] hover:bg-zinc-100 transition-colors" data-testid={`delete-usage-${r.id}`}>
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
              <PackageCheck className="w-4 h-4 text-[#002FA7]" /> Record Product Usage
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Date</Label>
              <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} data-testid="usage-date-input" />
            </div>
            <div>
              <Label>Category</Label>
              <Select value={form.category_id} onValueChange={(v) => setForm({ ...form, category_id: v, product_id: "" })}>
                <SelectTrigger data-testid="usage-category-select"><SelectValue placeholder="Filter by category" /></SelectTrigger>
                <SelectContent className="bg-white">
                  {cats.map((c) => (<SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>))}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label>Product</Label>
              <Select value={form.product_id} onValueChange={(v) => setForm({ ...form, product_id: v })}>
                <SelectTrigger data-testid="usage-product-select"><SelectValue placeholder="Choose product" /></SelectTrigger>
                <SelectContent className="bg-white max-h-72">
                  {filteredProducts.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} — <span className="font-mono-num">{p.current_stock}</span> in stock
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {chosenProduct && (
                <div className="text-xs text-zinc-500 mt-1 font-mono-num">
                  Available: {chosenProduct.current_stock} {chosenProduct.unit}
                </div>
              )}
            </div>
            <div>
              <Label>Qty</Label>
              <Input type="number" min="0" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} data-testid="usage-qty-input" />
            </div>
            <div>
              <Label>Serial No / MAC</Label>
              <Input value={form.serial_no} onChange={(e) => setForm({ ...form, serial_no: e.target.value })} placeholder="Optional" data-testid="usage-serial-input" />
            </div>
            <div className="col-span-2">
              <Label>Used for</Label>
              <Select value={form.used_for} onValueChange={(v) => setForm({ ...form, used_for: v })}>
                <SelectTrigger data-testid="usage-usedfor-select"><SelectValue /></SelectTrigger>
                <SelectContent className="bg-white">
                  <SelectItem value="user">Assigned to a User</SelectItem>
                  <SelectItem value="field">Deployed on Field</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.used_for === "user" ? (
              <div className="col-span-2">
                <Label>Assign to</Label>
                <Select value={form.assigned_user_id} onValueChange={(v) => setForm({ ...form, assigned_user_id: v })}>
                  <SelectTrigger data-testid="usage-assignee-select"><SelectValue placeholder="Select user" /></SelectTrigger>
                  <SelectContent className="bg-white max-h-72">
                    {users.map((u) => (<SelectItem key={u.id} value={u.id}>{u.name} — {u.email}</SelectItem>))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="col-span-2">
                <Label>Field Location</Label>
                <Input value={form.field_location} onChange={(e) => setForm({ ...form, field_location: e.target.value })} placeholder="Site / customer / tower ID" data-testid="usage-field-input" />
              </div>
            )}
            <div className="col-span-2">
              <Label>Remarks</Label>
              <Input value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} placeholder="Optional" data-testid="usage-remarks-input" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={submit} className="bg-[#002FA7] hover:bg-[#002FA7]/90" data-testid="save-usage-btn">Save Usage</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
