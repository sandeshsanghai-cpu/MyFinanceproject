import { useEffect, useState } from "react";
import { API, formatApiError } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

export default function Modules() {
  const [items, setItems] = useState([]);

  const load = async () => {
    const { data } = await API.get("/modules");
    setItems(data);
  };
  useEffect(() => { load(); }, []);

  const toggle = async (m, field) => {
    try {
      await API.put(`/modules/${m.id}`, { [field]: !m[field] });
      load();
    } catch (e) {
      toast.error(formatApiError(e));
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-[1200px]">
      <PageHeader title="Modules" subtitle="Enable, disable or hide modules across the CRM" />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {items.map((m) => (
          <div
            key={m.id}
            data-testid={`module-card-${m.key}`}
            className="bg-white border border-zinc-200 rounded-md p-5 flex items-center justify-between"
          >
            <div>
              <div className="font-heading font-semibold text-zinc-950">{m.name}</div>
              <div className="text-xs text-zinc-500 mt-0.5 font-mono-num">{m.key}</div>
            </div>
            <div className="flex items-center gap-6">
              <div className="text-right">
                <div className="text-xs uppercase tracking-wider text-zinc-500 mb-1">Active</div>
                <Switch
                  data-testid={`module-active-${m.key}`}
                  checked={m.is_active}
                  onCheckedChange={() => toggle(m, "is_active")}
                />
              </div>
              <div className="text-right">
                <div className="text-xs uppercase tracking-wider text-zinc-500 mb-1">Visible</div>
                <Switch
                  data-testid={`module-visible-${m.key}`}
                  checked={m.is_visible}
                  onCheckedChange={() => toggle(m, "is_visible")}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
