import { useEffect, useState } from "react";
import { API } from "@/lib/api";
import { PageHeader } from "@/components/PageHeader";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const actionColor = (a) => {
  if (a.startsWith("create")) return "bg-[#10B981]/10 text-[#059669]";
  if (a.startsWith("delete")) return "bg-[#EF4444]/10 text-[#DC2626]";
  if (a.startsWith("update")) return "bg-[#002FA7]/10 text-[#002FA7]";
  return "bg-zinc-100 text-zinc-700";
};

export default function AuditLogs() {
  const [items, setItems] = useState([]);

  useEffect(() => {
    API.get("/audit-logs").then((r) => setItems(r.data));
  }, []);

  return (
    <div className="p-6 md:p-8 max-w-[1600px]">
      <PageHeader title="Audit Logs" subtitle="Full change history across the CRM" />

      <div className="bg-white border border-zinc-200 rounded-md overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>User</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Entity</TableHead>
              <TableHead>Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-16 text-zinc-500">
                  No audit entries yet.
                </TableCell>
              </TableRow>
            )}
            {items.map((r) => (
              <TableRow key={r.id} data-testid={`audit-row-${r.id}`}>
                <TableCell className="font-mono-num text-xs text-zinc-600">
                  {new Date(r.created_at).toLocaleString("en-IN")}
                </TableCell>
                <TableCell>{r.user_email}</TableCell>
                <TableCell>
                  <span className={`inline-flex px-2 py-0.5 rounded text-xs ${actionColor(r.action)}`}>
                    {r.action}
                  </span>
                </TableCell>
                <TableCell className="text-zinc-700">{r.entity}</TableCell>
                <TableCell className="max-w-[420px] truncate text-xs text-zinc-500 font-mono-num">
                  {JSON.stringify(r.meta || {})}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
