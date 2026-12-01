"use client";

import { useEffect, useState } from "react";
import { Download, Search, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatManilaDateTime } from "@/lib/time";

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  summary: string;
  createdAt: string;
  actorName: string | null;
  actorRole: string | null;
  approverName: string | null;
}

const ACTION_FILTERS = [
  { value: "ALL", label: "All Events" },
  { value: "SC_PWD_DISCOUNT_APPLIED", label: "SC/PWD Discounts" },
  { value: "TRANSACTION_VOIDED", label: "Voids" },
  { value: "RETURN_REFUND", label: "Refunds" },
  { value: "RETURN_EXCHANGE", label: "Exchanges" },
  { value: "STOCK_ADJUSTMENT", label: "Stock Edits" },
  { value: "STOCK_IN", label: "Stock-In" },
  { value: "PIN_OVERRIDE_FAILED", label: "Failed PINs" },
];

export function AuditWorkspace() {
  const [action, setAction] = useState("ALL");
  const [q, setQ] = useState("");
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const params = new URLSearchParams();
      if (action !== "ALL") params.set("action", action);
      if (q.trim()) params.set("q", q.trim());
      const res = await fetch(`/api/audit?${params.toString()}`);
      if (!cancelled) {
        if (res.ok) {
          const json = await res.json();
          setLogs(json.logs ?? []);
        }
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [action, q]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#059669]" />
            Compliance &amp; Audit Logs
          </h1>
          <p className="text-xs text-slate-600">
            Immutable record of voids, returns, manual stock write-offs, PIN
            overrides, and BIR SC/PWD discounts.
          </p>
        </div>

        <a
          href={`/api/audit?action=${encodeURIComponent(action)}&q=${encodeURIComponent(q)}&format=csv`}
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "bg-white border-slate-300 text-xs"
          )}
        >
          <Download className="h-3.5 w-3.5 mr-1.5" />
          Export CSV
        </a>
      </div>

      <div className="flex flex-col md:flex-row gap-2 md:items-center justify-between">
        <div className="flex flex-wrap gap-1.5">
          {ACTION_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setAction(f.value)}
              className={`px-2.5 py-1 rounded-md border text-xs font-medium ${
                action === f.value
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="relative w-full md:w-72">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter logs..."
            className="pl-8 h-9 text-xs bg-white"
          />
        </div>
      </div>

      <Card className="border-slate-200 bg-white shadow-xs">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead className="text-xs">Timestamp</TableHead>
                <TableHead className="text-xs">Action</TableHead>
                <TableHead className="text-xs">Actor</TableHead>
                <TableHead className="text-xs">PIN Approver</TableHead>
                <TableHead className="text-xs">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="text-center py-8 text-xs text-slate-500"
                  >
                    Loading audit logs...
                  </TableCell>
                </TableRow>
              ) : logs.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="text-center py-8 text-xs text-slate-500"
                  >
                    No audit entries match the current filter.
                  </TableCell>
                </TableRow>
              ) : (
                logs.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                      {formatManilaDateTime(l.createdAt)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-mono ${
                          l.action.includes("VOID") ||
                          l.action.includes("FAILED") ||
                          l.action.includes("REFUND")
                            ? "border-red-200 bg-red-50 text-red-700"
                            : l.action.includes("EXCHANGE") ||
                                l.action.includes("ADJUSTMENT")
                              ? "border-amber-200 bg-amber-50 text-amber-800"
                              : "border-emerald-200 bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {l.action}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-slate-800">
                      {l.actorName ?? "System"}
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">
                      {l.approverName ?? "—"}
                    </TableCell>
                    <TableCell className="text-xs text-slate-700">
                      {l.summary}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
