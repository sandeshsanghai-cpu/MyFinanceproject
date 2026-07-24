import { useEffect, useState } from "react";
import { API, rupee, todayISO, formatApiError } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/context/AuthContext";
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
import { Plus, Pencil, Trash2, Filter } from "lucide-react";

const MODES = ["Cash", "UPI", "Bank Transfer", "Card"];

export default function Collections() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ date: todayISO(), amount: "", payment_mode: "Cash", customer_name: "", invoice_date: todayISO(), remarks: "" });

  const load = async () => {
    const params = {};
    if (dateFrom) params.date_from = dateFrom;
    if (dateTo) params.date_to = dateTo;
    const { data } = await API.get("/collections", { params });
    setItems(data);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line
  }, []);

  const openNew = () => {
    setEditing(null);
    setForm({ date: todayISO(), amount: "", payment_mode: "Cash", customer_name: "", invoice_date: todayISO(), remarks: "" });
    setOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({
      date: row.date.slice(0, 10),
      amount: row.amount,
      payment_mode: row.payment_mode,
      customer_name: row.customer_name || "",
      invoice_date: (row.invoice_date || row.date).slice(0, 10),
      remarks: row.remarks || "",
    });
    setOpen(true);
  };

  const submit = async () => {
    try {
      if (!form.customer_name.trim()) {
        toast.error("Customer name is required");
        return;
      }
      if (!form.amount || Number(form.amount) <= 0) {
        toast.error("Amount must be greater than 0");
        return;
      }
      const body = {
        date: form.date,
        amount: Number(form.amount),
        payment_mode: form.payment_mode,
        customer_name: form.customer_name.trim(),
        invoice_date: form.invoice_date,
        remarks: form.remarks,
      };
      if (editing) {
        await API.put(`/collections/${editing.id}`, body);
        toast.success("Collection updated");
      } else {
        await API.post("/collections", body);
        toast.success("Collection added");
      }
      setOpen(false);
      load();
    } catch (e) {
      toast.error(formatApiError(e));
    }
  };

  const remove = async (row) => {
    if (!window.confirm("Delete this collection entry?")) return;
    try {
      await API.delete(`/collections/${row.id}`);
      toast.success("Deleted");
      load();
    } catch (e) {
      toast.error(formatApiError(e));
    }
  };

  const total = items.reduce((s, x) => s + x.amount, 0);

  return (
    <div className="p-6 md:p-8 max-w-[1600px]">
      <PageHeader
        title="Collections"
        subtitle="Daily cash collection entries"
        actions={
          <Button data-testid="add-collection-btn" onClick={openNew} className="bg-[#002FA7] hover:bg-[#002FA7]/90">
            <Plus className="w-4 h-4 mr-1" /> New Collection
          </Button>
        }
      />

      <div className="bg-white border border-zinc-200 rounded-md p-4 mb-6 flex flex-wrap items-end gap-3">
        <div className="flex items-center gap-2 text-zinc-600 text-sm mr-2">
          <Filter className="w-4 h-4" /> Filters
        </div>
        <div>
          <Label className="text-xs text-zinc-500">From</Label>
          <Input
            data-testid="filter-date-from"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-40"
          />
        </div>
        <div>
          <Label className="text-xs text-zinc-500">To</Label>
          <Input
            data-testid="filter-date-to"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-40"
          />
        </div>
        <Button variant="outline" onClick={load} data-testid="apply-filter-btn">
          Apply
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setDateFrom("");
            setDateTo("");
            setTimeout(load, 0);
          }}
        >
          Clear
        </Button>
        <div className="ml-auto text-sm text-zinc-500">
          Total: <span className="font-mono-num text-zinc-950 font-semibold" data-testid="collections-total">{rupee(total)}</span>
        </div>
      </div>

      <div className="bg-white border border-zinc-200 rounded-md overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Invoice Date</TableHead>
              {user.role !== "user" && <TableHead>User</TableHead>}
              <TableHead>Mode</TableHead>
              <TableHead>Remarks</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="w-24 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-16 text-zinc-500">
                  No entries. Click "New Collection" to add one.
                </TableCell>
              </TableRow>
            )}
            {items.map((r) => (
              <TableRow key={r.id} data-testid={`collection-row-${r.id}`}>
                <TableCell className="font-mono-num">{r.date.slice(0, 10)}</TableCell>
                <TableCell className="font-medium">{r.customer_name || "—"}</TableCell>
                <TableCell className="font-mono-num text-zinc-600">
                  {(r.invoice_date || r.date).slice(0, 10)}
                </TableCell>
                {user.role !== "user" && <TableCell>{r.user_name}</TableCell>}
                <TableCell>
                  <span className="inline-flex px-2 py-0.5 rounded text-xs bg-zinc-100 text-zinc-700">
                    {r.payment_mode}
                  </span>
                </TableCell>
                <TableCell className="max-w-[280px] truncate text-zinc-600">{r.remarks || "—"}</TableCell>
                <TableCell className="text-right font-mono-num font-medium">{rupee(r.amount)}</TableCell>
                <TableCell className="text-right">
                  <div className="inline-flex items-center gap-1">
                    <button
                      data-testid={`edit-collection-${r.id}`}
                      onClick={() => openEdit(r)}
                      className="p-1.5 rounded text-zinc-500 hover:text-[#002FA7] hover:bg-zinc-100 transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      data-testid={`delete-collection-${r.id}`}
                      onClick={() => remove(r)}
                      className="p-1.5 rounded text-zinc-500 hover:text-[#DC2626] hover:bg-zinc-100 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-white">
          <DialogHeader>
            <DialogTitle className="font-heading">{editing ? "Edit Collection" : "New Collection"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Customer / Party Name</Label>
              <Input
                value={form.customer_name}
                onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
                placeholder="e.g. Rakesh Traders"
                data-testid="collection-customer-input"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Entry Date</Label>
                <Input
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  data-testid="collection-date-input"
                />
              </div>
              <div>
                <Label>Invoice Date</Label>
                <Input
                  type="date"
                  value={form.invoice_date}
                  onChange={(e) => setForm({ ...form, invoice_date: e.target.value })}
                  data-testid="collection-invoice-date-input"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Amount (₹)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  data-testid="collection-amount-input"
                />
              </div>
              <div>
                <Label>Payment Mode</Label>
                <Select
                  value={form.payment_mode}
                  onValueChange={(v) => setForm({ ...form, payment_mode: v })}
                >
                  <SelectTrigger data-testid="collection-mode-select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-white">
                    {MODES.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>Remarks</Label>
              <Input
                value={form.remarks}
                onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                placeholder="Optional"
                data-testid="collection-remarks-input"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={submit}
              className="bg-[#002FA7] hover:bg-[#002FA7]/90"
              data-testid="save-collection-btn"
            >
              {editing ? "Update" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
