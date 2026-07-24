import { useEffect, useState } from "react";
import { API, formatApiError } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";

export default function Categories() {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");

  const load = async () => {
    const { data } = await API.get("/categories");
    setItems(data);
  };
  useEffect(() => { load(); }, []);

  const create = async () => {
    try {
      if (!name.trim()) return;
      await API.post("/categories", { name: name.trim() });
      toast.success("Category added");
      setName("");
      setOpen(false);
      load();
    } catch (e) {
      toast.error(formatApiError(e));
    }
  };

  const toggle = async (c) => {
    try {
      await API.put(`/categories/${c.id}`, { status: c.status === "active" ? "inactive" : "active" });
      load();
    } catch (e) {
      toast.error(formatApiError(e));
    }
  };

  const remove = async (c) => {
    if (!window.confirm(`Delete category "${c.name}"?`)) return;
    try {
      await API.delete(`/categories/${c.id}`);
      toast.success("Deleted");
      load();
    } catch (e) {
      toast.error(formatApiError(e));
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-[1200px]">
      <PageHeader
        title="Expense Categories"
        subtitle="Manage categories used across the expenses module"
        actions={
          <Button data-testid="add-category-btn" onClick={() => setOpen(true)} className="bg-[#002FA7] hover:bg-[#002FA7]/90">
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
            {items.map((c) => (
              <TableRow key={c.id} data-testid={`category-row-${c.id}`}>
                <TableCell className="font-medium">{c.name}</TableCell>
                <TableCell>
                  <Switch
                    data-testid={`category-toggle-${c.id}`}
                    checked={c.status === "active"}
                    onCheckedChange={() => toggle(c)}
                  />
                </TableCell>
                <TableCell className="text-right">
                  <button
                    data-testid={`delete-category-${c.id}`}
                    onClick={() => remove(c)}
                    className="p-1.5 rounded text-zinc-500 hover:text-[#DC2626] hover:bg-zinc-100 transition-colors"
                  >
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
          <DialogHeader>
            <DialogTitle className="font-heading">New Category</DialogTitle>
          </DialogHeader>
          <div>
            <Label>Category Name</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Fuel"
              data-testid="category-name-input"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={create} className="bg-[#002FA7] hover:bg-[#002FA7]/90" data-testid="save-category-btn">
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
