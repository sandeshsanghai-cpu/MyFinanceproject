import { useEffect, useState } from "react";
import { API, rupee, todayISO, formatApiError } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Plus, Pencil, Trash2, Filter } from "lucide-react";

const MODES = ["Cash", "UPI", "Bank Transfer", "Card"];

export default function Expenses() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ date: todayISO(), category_id: "", amount: "", payment_mode: "Cash", description: "" });

  const load = async () => {
    const params = {};
    if (dateFrom) params.date_from = dateFrom;
    if (dateTo) params.date_to = dateTo;
    if (catFilter && catFilter !== "all") params.category_id = catFilter;
    const { data } = await API.get("/expenses", { params });
    setItems(data);
  };

  useEffect(() => {
    (async () => {
      const { data } = await API.get("/categories");
      setCategories(data);
    })();
    load();
    // eslint-disable-next-line
  }, []);

  const openNew = () => {
    setEditing(null);
    setForm({ date: todayISO(), category_id: categories[0]?.id || "", amount: "", payment_mode: "Cash", description: "" });
    setOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({
      date: row.date.slice(0, 10),
      category_id: row.category_id,
      amount: row.amount,
      payment_mode: row.payment_mode || "Cash",
      description: row.description || "",
    });
    setOpen(true);
  };

  const submit = async () => {
    try {
      if (!form.category_id) {
        toast.error("Choose a category");
        return;
      }
      if (!form.amount || Number(form.amount) <= 0) {
        toast.error("Amount must be greater than 0");
        return;
      }
      const body = {
        date: form.date,
        category_id: form.category_id,
        amount: Number(form.amount),
        payment_mode: form.payment_mode,
        description: form.description,
      };
      if (editing) {
        await API.put(`/expenses/${editing.id}`, body);
        toast.success("Expense updated");
      } else {
        await API.post("/expenses", body);
        toast.success("Expense added");
      }
      setOpen(false);
      load();
    } catch (e) {
      toast.error(formatApiError(e));
    }
  };

  const remove = async (row) => {
    if (!window.confirm("Delete this expense?")) return;
    try {
      await API.delete(`/expenses/${row.id}`);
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
        title="Expenses"
        subtitle="Category-wise expense tracking"
        actions={
          <Button data-testid="add-expense-btn" onClick={openNew} className="bg-[#002FA7] hover:bg-[#002FA7]/90">
            <Plus className="w-4 h-4 mr-1" /> New Expense
          </Button>
        }
      />

      <div className="bg-white border border-zinc-200 rounded-md p-4 mb-6 flex flex-wrap items-end gap-3">
        <div className="flex items-center gap-2 text-zinc-600 text-sm mr-2">
          <Filter className="w-4 h-4" /> Filters
        </div>
        <div>
          <Label className="text-xs text-zinc-500">From</Label>
          <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-40" />
        </div>
        <div>
          <Label className="text-xs text-zinc-500">To</Label>
          <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-40" />
        </div>
        <div className="min-w-[180px]">
          <Label className="text-xs text-zinc-500">Category</Label>
          <Select value={catFilter} onValueChange={setCatFilter}>
            <SelectTrigger data-testid="filter-category-select">
              <SelectValue placeholder="All" />
            </SelectTrigger>
            <SelectContent className="bg-white">
              <SelectItem value="all">All categories</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" onClick={load}>Apply</Button>
        <Button
          variant="ghost"
          onClick={() => {
            setDateFrom("");
            setDateTo("");
            setCatFilter("all");
            setTimeout(load, 0);
          }}
        >
          Clear
        </Button>
        <div className="ml-auto text-sm text-zinc-500">
          Total: <span className="font-mono-num text-zinc-950 font-semibold" data-testid="expenses-total">{rupee(total)}</span>
        </div>
      </div>

      <div className="bg-white border border-zinc-200 rounded-md overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Mode</TableHead>
              {user.role !== "user" && <TableHead>User</TableHead>}
              <TableHead>Description</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="w-24 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-16 text-zinc-500">
                  No expenses. Add one to get started.
                </TableCell>
              </TableRow>
            )}
            {items.map((r) => (
              <TableRow key={r.id} data-testid={`expense-row-${r.id}`}>
                <TableCell className="font-mono-num">{r.date.slice(0, 10)}</TableCell>
                <TableCell>
                  <span className="inline-flex px-2 py-0.5 rounded text-xs bg-[#EF4444]/10 text-[#DC2626] border border-[#EF4444]/20">
                    {r.category_name}
                  </span>
                </TableCell>
                <TableCell>
                  <span
                    className={`inline-flex px-2 py-0.5 rounded text-xs ${
                      (r.payment_mode || "Cash") === "Cash"
                        ? "bg-[#10B981]/10 text-[#059669]"
                        : "bg-zinc-100 text-zinc-700"
                    }`}
                  >
                    {r.payment_mode || "Cash"}
                  </span>
                </TableCell>
                {user.role !== "user" && <TableCell>{r.user_name}</TableCell>}
                <TableCell className="max-w-[300px] truncate text-zinc-600">{r.description || "—"}</TableCell>
                <TableCell className="text-right font-mono-num font-medium text-[#DC2626]">
                  {rupee(r.amount)}
                </TableCell>
                <TableCell className="text-right">
                  <div className="inline-flex items-center gap-1">
                    <button
                      data-testid={`edit-expense-${r.id}`}
                      onClick={() => openEdit(r)}
                      className="p-1.5 rounded text-zinc-500 hover:text-[#002FA7] hover:bg-zinc-100 transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      data-testid={`delete-expense-${r.id}`}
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
            <DialogTitle className="font-heading">{editing ? "Edit Expense" : "New Expense"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Date</Label>
                <Input
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  data-testid="expense-date-input"
                />
              </div>
              <div>
                <Label>Amount (₹)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  data-testid="expense-amount-input"
                />
              </div>
            </div>
            <div>
              <Label>Category</Label>
              <Select value={form.category_id} onValueChange={(v) => setForm({ ...form, category_id: v })}>
                <SelectTrigger data-testid="expense-category-select">
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent className="bg-white">
                  {categories.filter((c) => c.status === "active").map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Payment Mode</Label>
              <Select value={form.payment_mode} onValueChange={(v) => setForm({ ...form, payment_mode: v })}>
                <SelectTrigger data-testid="expense-mode-select">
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
              <div className="text-xs text-zinc-500 mt-1">
                Only <b>Cash</b> expenses reduce your reconciled cash-in-hand on the Daily Sheet.
              </div>
            </div>
            <div>
              <Label>Description</Label>
              <Textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Optional"
                rows={3}
                data-testid="expense-description-input"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              onClick={submit}
              className="bg-[#002FA7] hover:bg-[#002FA7]/90"
              data-testid="save-expense-btn"
            >
              {editing ? "Update" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
