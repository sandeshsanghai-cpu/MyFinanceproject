import { useEffect, useState } from "react";
import { API, rupee, formatApiError } from "@/lib/api";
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
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { Plus, Pencil, Trash2 } from "lucide-react";

export default function ProductCategories() {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: "", status: "active" });

  const load = async () => {
    const { data } = await API.get("/product-categories");
    setItems(data);
  };
  useEffect(() => { load(); }, []);

  const openNew = () => {
    setEditing(null);
    setForm({ name: "", status: "active" });
    setOpen(true);
  };
  const openEdit = (r) => {
    setEditing(r);
    setForm({ name: r.name, status: r.status });
    setOpen(true);
  };

  const submit = async () => {
    try {
      if (!form.name.trim()) { toast.error("Name required"); return; }
      if (editing) {
        await API.put(`/product-categories/${editing.id}`, form);
        toast.success("Category updated");
      } else {
        await API.post("/product-categories", form);
        toast.success("Category created");
      }
      setOpen(false);
      load();
    } catch (e) { toast.error(formatApiError(e)); }
  };
  const toggle = async (c) => {
    try {
      await API.put(`/product-categories/${c.id}`, { status: c.status === "active" ? "inactive" : "active" });
      load();
    } catch (e) { toast.error(formatApiError(e)); }
  };
  const remove = async (c) => {
    if (!window.confirm(`Delete "${c.name}"?`)) return;
    try {
      await API.delete(`/product-categories/${c.id}`);
      toast.success("Deleted");
      load();
    } catch (e) { toast.error(formatApiError(e)); }
  };

  return (
    <div className="p-6 md:p-8 max-w-[1200px]">
      <PageHeader
        title="Product Categories"
        subtitle="Categories used across the inventory module"
        actions={
          <Button data-testid="add-pc-btn" onClick={openNew} className="bg-[#002FA7] hover:bg-[#002FA7]/90">
            <Plus className="w-4 h-4 mr-1" /> New Category
          </Button>
        }
      />

      <div className="bg-white border border-zinc-200 rounded-md overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="w-32">Active</TableHead>
              <TableHead className="w-24 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && (
              <TableRow><TableCell colSpan={3} className="text-center py-16 text-zinc-500">No categories. Add one to get started.</TableCell></TableRow>
            )}
            {items.map((c) => (
              <TableRow key={c.id} data-testid={`pc-row-${c.id}`}>
                <TableCell className="font-medium">{c.name}</TableCell>
                <TableCell>
                  <Switch checked={c.status === "active"} onCheckedChange={() => toggle(c)} data-testid={`pc-toggle-${c.id}`} />
                </TableCell>
                <TableCell className="text-right">
                  <button onClick={() => openEdit(c)} className="p-1.5 rounded text-zinc-500 hover:text-[#002FA7] hover:bg-zinc-100 transition-colors" data-testid={`edit-pc-${c.id}`}>
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => remove(c)} className="p-1.5 rounded text-zinc-500 hover:text-[#DC2626] hover:bg-zinc-100 transition-colors" data-testid={`delete-pc-${c.id}`}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-white">
          <DialogHeader><DialogTitle className="font-heading">{editing ? "Edit" : "New"} Category</DialogTitle></DialogHeader>
          <div>
            <Label>Name</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Router, Cable, Ink" data-testid="pc-name-input" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={submit} className="bg-[#002FA7] hover:bg-[#002FA7]/90" data-testid="save-pc-btn">{editing ? "Update" : "Create"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
