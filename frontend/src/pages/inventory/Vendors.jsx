import { useEffect, useState } from "react";
import { API, formatApiError } from "@/lib/api";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Phone, LifeBuoy, Mail } from "lucide-react";

export default function Vendors({ readOnly = false }) {
  const { user } = useAuth();
  const canEdit = !readOnly && (user?.role === "super_admin" || user?.role === "admin");
  const canDelete = !readOnly && user?.role === "super_admin";
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: "", address: "", contact: "", support_contact: "", email: "", notes: "",
  });

  const load = async () => {
    const { data } = await API.get("/vendors");
    setItems(data);
  };
  useEffect(() => { load(); }, []);

  const openNew = () => {
    setEditing(null);
    setForm({ name: "", address: "", contact: "", support_contact: "", email: "", notes: "" });
    setOpen(true);
  };
  const openEdit = (r) => {
    setEditing(r);
    setForm({
      name: r.name || "", address: r.address || "", contact: r.contact || "",
      support_contact: r.support_contact || "", email: r.email || "", notes: r.notes || "",
    });
    setOpen(true);
  };

  const submit = async () => {
    if (!form.name.trim()) { toast.error("Vendor name required"); return; }
    try {
      if (editing) {
        await API.put(`/vendors/${editing.id}`, form);
        toast.success("Vendor updated");
      } else {
        await API.post("/vendors", form);
        toast.success("Vendor created");
      }
      setOpen(false);
      load();
    } catch (e) { toast.error(formatApiError(e)); }
  };
  const remove = async (v) => {
    if (!window.confirm(`Delete vendor "${v.name}"?`)) return;
    try { await API.delete(`/vendors/${v.id}`); toast.success("Deleted"); load(); }
    catch (e) { toast.error(formatApiError(e)); }
  };

  return (
    <div className="p-6 md:p-8 max-w-[1400px]">
      <PageHeader
        title={readOnly ? "Vendor Directory" : "Vendors"}
        subtitle={readOnly ? "All registered vendors and their contact details" : "Manage vendors and their support contacts"}
        actions={
          canEdit && (
            <Button data-testid="add-vendor-btn" onClick={openNew} className="bg-[#002FA7] hover:bg-[#002FA7]/90">
              <Plus className="w-4 h-4 mr-1" /> New Vendor
            </Button>
          )
        }
      />

      <div className="bg-white border border-zinc-200 rounded-md overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>Support</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Address</TableHead>
              {(canEdit || canDelete) && <TableHead className="w-24 text-right">Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && (
              <TableRow><TableCell colSpan={6} className="text-center py-16 text-zinc-500">No vendors yet.</TableCell></TableRow>
            )}
            {items.map((v) => (
              <TableRow key={v.id} data-testid={`vendor-row-${v.id}`}>
                <TableCell className="font-medium">{v.name}</TableCell>
                <TableCell>
                  {v.contact && (
                    <span className="inline-flex items-center gap-1 text-zinc-700"><Phone className="w-3 h-3" /> {v.contact}</span>
                  )}
                </TableCell>
                <TableCell>
                  {v.support_contact && (
                    <span className="inline-flex items-center gap-1 text-zinc-700"><LifeBuoy className="w-3 h-3" /> {v.support_contact}</span>
                  )}
                </TableCell>
                <TableCell>
                  {v.email && (
                    <span className="inline-flex items-center gap-1 text-zinc-700"><Mail className="w-3 h-3" /> {v.email}</span>
                  )}
                </TableCell>
                <TableCell className="text-zinc-600 max-w-[280px] truncate">{v.address || "—"}</TableCell>
                {(canEdit || canDelete) && (
                  <TableCell className="text-right">
                    {canEdit && (
                      <button onClick={() => openEdit(v)} className="p-1.5 rounded text-zinc-500 hover:text-[#002FA7] hover:bg-zinc-100 transition-colors" data-testid={`edit-vendor-${v.id}`}>
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}
                    {canDelete && (
                      <button onClick={() => remove(v)} className="p-1.5 rounded text-zinc-500 hover:text-[#DC2626] hover:bg-zinc-100 transition-colors" data-testid={`delete-vendor-${v.id}`}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-white max-w-lg">
          <DialogHeader><DialogTitle className="font-heading">{editing ? "Edit Vendor" : "New Vendor"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Name *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="ABC Networks Pvt Ltd" data-testid="vendor-name-input" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Primary Contact</Label>
                <Input value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} placeholder="+91 98…" data-testid="vendor-contact-input" />
              </div>
              <div>
                <Label>Support Contact</Label>
                <Input value={form.support_contact} onChange={(e) => setForm({ ...form, support_contact: e.target.value })} placeholder="1800-…" data-testid="vendor-support-input" />
              </div>
            </div>
            <div>
              <Label>Email</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="sales@vendor.com" data-testid="vendor-email-input" />
            </div>
            <div>
              <Label>Address</Label>
              <Textarea rows={3} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} data-testid="vendor-address-input" />
            </div>
            <div>
              <Label>Notes</Label>
              <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Payment terms, credit line…" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={submit} className="bg-[#002FA7] hover:bg-[#002FA7]/90" data-testid="save-vendor-btn">{editing ? "Update" : "Create"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
