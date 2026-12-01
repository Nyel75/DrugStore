"use client";

import { useEffect, useState } from "react";
import { Ban, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatPeso } from "@/lib/format";
import { formatManilaDateTime } from "@/lib/time";

interface ShiftSummaryResponse {
  todayYmd: string;
  cashierName: string;
  summary: {
    completedCount: number;
    voidedCount: number;
    scPwdCount: number;
    cashSales: number;
    cashRefundOutflow: number;
    exchangeCashInflow: number;
    expectedCashInDrawer: number;
    gcashSales: number;
    mayaSales: number;
    bankSales: number;
    totalCollected: number;
  };
  recentTransactions: Array<{
    id: string;
    refCode: string;
    status: string;
    netAmount: number;
    paymentMethod: string;
    paymentReference: string | null;
    isScPwd: boolean;
    createdAt: string;
  }>;
}

export function ShiftSummarySheet({
  open,
  onOpenChange,
  onVoidSuccess,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onVoidSuccess?: () => void;
}) {
  const [data, setData] = useState<ShiftSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const [voidTarget, setVoidTarget] = useState<{
    id: string;
    refCode: string;
    netAmount: number;
  } | null>(null);
  const [pin, setPin] = useState("");
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState(true);
  const [voidError, setVoidError] = useState<string | null>(null);
  const [voiding, setVoiding] = useState(false);

  async function loadSummary() {
    setLoading(true);
    try {
      const res = await fetch("/api/pos/shift-summary");
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/pos/shift-summary");
      if (!cancelled) {
        if (res.ok) {
          setData(await res.json());
        }
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  async function handleVoidSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!voidTarget) return;
    setVoidError(null);
    setVoiding(true);
    try {
      const res = await fetch(`/api/transactions/${voidTarget.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin, reason, restock }),
      });
      const json = await res.json();
      if (!res.ok) {
        setVoidError(json.error ?? "Failed to void transaction.");
        return;
      }
      setVoidTarget(null);
      setPin("");
      setReason("");
      await loadSummary();
      onVoidSuccess?.();
    } catch {
      setVoidError("Network error while voiding.");
    } finally {
      setVoiding(false);
    }
  }

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="w-full sm:max-w-lg bg-white overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-[#059669]" />
              Shift Cash &amp; E-Wallet Summary
            </SheetTitle>
            <SheetDescription>
              {data
                ? `${data.cashierName} · ${data.todayYmd} (Asia/Manila)`
                : "Loading today's shift totals..."}
            </SheetDescription>
          </SheetHeader>

          {loading && !data ? (
            <div className="p-4 text-sm text-slate-500">Loading shift...</div>
          ) : data ? (
            <div className="p-4 space-y-4">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5">
                <div className="text-xs font-medium text-emerald-800">
                  Expected Cash in Drawer
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-emerald-900 mt-0.5">
                  {formatPeso(data.summary.expectedCashInDrawer)}
                </div>
                <div className="text-[11px] text-emerald-700 mt-1 flex flex-wrap gap-x-3">
                  <span>Cash Sales: {formatPeso(data.summary.cashSales)}</span>
                  <span>
                    Exchanges: +{formatPeso(data.summary.exchangeCashInflow)}
                  </span>
                  <span>
                    Cash Refunds: -{formatPeso(data.summary.cashRefundOutflow)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-md border border-slate-200 p-2.5 bg-slate-50">
                  <div className="text-slate-500">GCash</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {formatPeso(data.summary.gcashSales)}
                  </div>
                </div>
                <div className="rounded-md border border-slate-200 p-2.5 bg-slate-50">
                  <div className="text-slate-500">Maya</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {formatPeso(data.summary.mayaSales)}
                  </div>
                </div>
                <div className="rounded-md border border-slate-200 p-2.5 bg-slate-50">
                  <div className="text-slate-500">Bank Transfer</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {formatPeso(data.summary.bankSales)}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-600 px-1">
                <span>
                  Completed Sales: <strong>{data.summary.completedCount}</strong>
                </span>
                <span>
                  SC/PWD: <strong>{data.summary.scPwdCount}</strong>
                </span>
                <span>
                  Voided: <strong>{data.summary.voidedCount}</strong>
                </span>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Recent Shift Transactions
                </div>
                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                  {data.recentTransactions.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500 text-center">
                      No transactions recorded yet today.
                    </div>
                  ) : (
                    data.recentTransactions.map((t) => (
                      <div
                        key={t.id}
                        className="p-3 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-mono font-semibold text-slate-900 flex items-center gap-1.5">
                            {t.refCode}
                            {t.status === "VOIDED" ? (
                              <Badge
                                variant="outline"
                                className="border-red-200 bg-red-50 text-red-700 text-[10px]"
                              >
                                VOIDED
                              </Badge>
                            ) : t.isScPwd ? (
                              <Badge
                                variant="outline"
                                className="border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px]"
                              >
                                SC/PWD
                              </Badge>
                            ) : null}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            {formatManilaDateTime(t.createdAt)} · {t.paymentMethod}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold tabular-nums text-slate-900">
                            {formatPeso(t.netAmount)}
                          </span>
                          {t.status === "COMPLETED" ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setVoidTarget({
                                  id: t.id,
                                  refCode: t.refCode,
                                  netAmount: t.netAmount,
                                });
                                setVoidError(null);
                              }}
                              className="h-7 px-2 text-[11px] border-red-200 text-red-700 hover:bg-red-50"
                            >
                              <Ban className="h-3 w-3 mr-1" />
                              Void
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      <Dialog
        open={Boolean(voidTarget)}
        onOpenChange={(o) => !o && setVoidTarget(null)}
      >
        <DialogContent className="sm:max-w-md bg-white border-slate-200">
          <DialogHeader>
            <DialogTitle className="text-red-700 flex items-center gap-2">
              <Ban className="h-5 w-5" />
              Void Transaction {voidTarget?.refCode}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600">
              Requires Pharmacist or Admin 4-digit PIN approval. Amount:{" "}
              {formatPeso(voidTarget?.netAmount ?? 0)}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleVoidSubmit} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="void-pin">Pharmacist / Admin 4-Digit PIN</Label>
              <Input
                id="void-pin"
                type="password"
                maxLength={4}
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="••••"
                className="font-mono tracking-widest"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="void-reason">Void Reason</Label>
              <Input
                id="void-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Wrong quantity scanned"
                required
              />
            </div>
            <div className="flex items-center gap-2 pt-1">
              <input
                id="void-restock"
                type="checkbox"
                checked={restock}
                onChange={(e) => setRestock(e.target.checked)}
                className="h-4 w-4"
              />
              <Label htmlFor="void-restock" className="text-xs font-normal">
                Return items to sellable FEFO batches (uncheck to quarantine)
              </Label>
            </div>
            {voidError ? (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {voidError}
              </div>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setVoidTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={voiding}
                className="bg-[#DC2626] hover:bg-red-700 text-white"
              >
                {voiding ? "Voiding..." : "Confirm Void"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
