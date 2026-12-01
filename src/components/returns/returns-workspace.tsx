"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Lock,
  RotateCcw,
  Search,
  ShieldAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatPeso } from "@/lib/format";
import { round2 } from "@/lib/pricing";
import { formatManilaDateTime } from "@/lib/time";

interface TxnItemRow {
  id: string;
  productId: string;
  batchId: string;
  unitLabel: string;
  qtyDeducted: number;
  qtyReturned: number;
  unitPrice: number;
  subtotal: number;
  brandName: string;
  genericName: string;
  dosage: string;
  baseUnit: string;
  isColdChain: boolean;
  batchNumber: string;
  expiryDate: string;
  returnableQty: number;
}

interface TxnSearchResult {
  id: string;
  refCode: string;
  status: string;
  netAmount: number;
  paymentMethod: string;
  isScPwd: boolean;
  scPwdName: string | null;
  createdAt: string;
  cashierName: string;
  items: TxnItemRow[];
}

interface ReturnRecordRow {
  id: string;
  returnRefCode: string;
  originalRefCode: string;
  type: "REFUND" | "EXCHANGE";
  restocked: boolean;
  reason: string;
  returnedAmount: number;
  exchangeAmount: number;
  amountAdjusted: number;
  paymentMethod: string;
  createdAt: string;
  processedByName: string;
  approvedByName: string;
}

interface ExchangeProduct {
  id: string;
  brandName: string;
  genericName: string;
  dosage: string;
  baseUnit: string;
  sellingPrice: number;
  isVatExemptEligible: boolean;
  sellableQty: number;
}

export function ReturnsWorkspace() {
  const [query, setQuery] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [txns, setTxns] = useState<TxnSearchResult[]>([]);
  const [recentReturns, setRecentReturns] = useState<ReturnRecordRow[]>([]);
  const [catalog, setCatalog] = useState<ExchangeProduct[]>([]);

  const [selectedTxn, setSelectedTxn] = useState<TxnSearchResult | null>(null);
  const [returnQtyMap, setReturnQtyMap] = useState<Record<string, number>>({});
  const [resolutionType, setResolutionType] = useState<"REFUND" | "EXCHANGE">(
    "EXCHANGE"
  );
  const [restocked, setRestocked] = useState(false);
  const [reason, setReason] = useState("");
  const [exchangeList, setExchangeList] = useState<
    Array<{ productId: string; qtyBaseUnits: number }>
  >([]);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "GCASH" | "MAYA">(
    "CASH"
  );
  const [paymentRef, setPaymentRef] = useState("");

  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [pin, setPin] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (dateFilter) params.set("date", dateFilter);

    const [tRes, rRes, pRes] = await Promise.all([
      fetch(`/api/transactions?${params.toString()}`),
      fetch("/api/returns"),
      fetch("/api/pos/lookup"),
    ]);

    if (tRes.ok) {
      const tj = await tRes.json();
      setTxns(tj.transactions ?? []);
    }
    if (rRes.ok) {
      const rj = await rRes.json();
      setRecentReturns(rj.returns ?? []);
    }
    if (pRes.ok) {
      const pj = await pRes.json();
      setCatalog(pj.results ?? []);
    }
  }, [dateFilter, query]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (dateFilter) params.set("date", dateFilter);

      const [tRes, rRes, pRes] = await Promise.all([
        fetch(`/api/transactions?${params.toString()}`),
        fetch("/api/returns"),
        fetch("/api/pos/lookup"),
      ]);

      if (!cancelled) {
        if (tRes.ok) {
          const tj = await tRes.json();
          setTxns(tj.transactions ?? []);
        }
        if (rRes.ok) {
          const rj = await rRes.json();
          setRecentReturns(rj.returns ?? []);
        }
        if (pRes.ok) {
          const pj = await pRes.json();
          setCatalog(pj.results ?? []);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dateFilter, query]);

  function selectTransaction(txn: TxnSearchResult) {
    setSelectedTxn(txn);
    const initialMap: Record<string, number> = {};
    for (const it of txn.items) {
      initialMap[it.id] = 0;
    }
    setReturnQtyMap(initialMap);
    setExchangeList([]);
    setReason("");
    setRestocked(false);
    setSubmitError(null);
    setSuccessBanner(null);
  }

  const selectedReturnItems = (selectedTxn?.items ?? [])
    .map((it) => ({
      item: it,
      qty: returnQtyMap[it.id] ?? 0,
    }))
    .filter((x) => x.qty > 0);

  const hasColdChain = selectedReturnItems.some((x) => x.item.isColdChain);

  const returnedValue = round2(
    selectedReturnItems.reduce(
      (sum, x) => sum + (x.item.subtotal / x.item.qtyDeducted) * x.qty,
      0
    )
  );

  const exchangeValue = round2(
    exchangeList.reduce((sum, ex) => {
      const prod = catalog.find((p) => p.id === ex.productId);
      if (!prod) return sum;
      const baseGross = prod.sellingPrice * ex.qtyBaseUnits;
      if (selectedTxn?.isScPwd && prod.isVatExemptEligible) {
        return sum + round2((baseGross / 1.12) * 0.8);
      }
      return sum + round2(baseGross);
    }, 0)
  );

  const netAdjustment =
    resolutionType === "REFUND"
      ? round2(-returnedValue)
      : round2(exchangeValue - returnedValue);

  function addExchangeRow() {
    const firstValid = catalog.find((c) => c.sellableQty > 0);
    if (!firstValid) return;
    setExchangeList((prev) => [
      ...prev,
      { productId: firstValid.id, qtyBaseUnits: 1 },
    ]);
  }

  async function submitWithPin(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTxn) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          originalTransactionId: selectedTxn.id,
          pharmacistPin: pin,
          type: resolutionType,
          restocked,
          reason,
          paymentMethod,
          paymentReference: paymentRef.trim() || undefined,
          returnedItems: selectedReturnItems.map((x) => ({
            transactionItemId: x.item.id,
            qtyBaseUnits: x.qty,
          })),
          exchangeItems:
            resolutionType === "EXCHANGE" ? exchangeList : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setSubmitError(json.error ?? "Failed to authorize return.");
        return;
      }

      setPinModalOpen(false);
      setPin("");
      setSelectedTxn(null);
      setSuccessBanner(
        `${json.returnRecord.returnRefCode} approved by ${json.returnRecord.approvedByName} — ${restocked ? "Returned to Sellable Stock" : "Quarantined"}`
      );
      await loadAll();
    } catch {
      setSubmitError("Network error while processing return.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold text-slate-900">
          Returns, Refunds &amp; Exchanges (&ldquo;Papalitan&rdquo;)
        </h1>
        <p className="text-xs text-slate-600">
          Separates financial adjustments from physical restocking. Pharmacist or
          Admin 4-digit PIN approval is required for every transaction.
        </p>
      </div>

      {successBanner ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
          {successBanner}
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Transaction Lookup */}
        <div className="lg:col-span-5 space-y-3">
          <Card className="border-slate-200 bg-white shadow-xs">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">
                1. Lookup Past Sale
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="TXN Ref Code, medicine name, or SC/PWD..."
                    className="pl-8 h-9 text-xs"
                  />
                </div>
                <Input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="w-36 h-9 text-xs"
                />
              </div>

              <div className="max-h-96 overflow-y-auto divide-y divide-slate-200 rounded-md border border-slate-200">
                {txns.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 text-center">
                    No matching transactions found.
                  </div>
                ) : (
                  txns.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => selectTransaction(t)}
                      className={`w-full text-left p-2.5 hover:bg-slate-50 transition-colors ${
                        selectedTxn?.id === t.id ? "bg-slate-100" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {t.refCode}
                        </span>
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            t.status === "COMPLETED"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : t.status === "PARTIALLY_RETURNED"
                                ? "border-amber-200 bg-amber-50 text-amber-800"
                                : "border-red-200 bg-red-50 text-red-700"
                          }`}
                        >
                          {t.status}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5 flex justify-between">
                        <span>{formatManilaDateTime(t.createdAt)}</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatPeso(t.netAmount)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {t.items.map((i) => `${i.brandName} ×${i.qtyDeducted}`).join(", ")}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: Resolution Builder */}
        <div className="lg:col-span-7">
          <Card className="border-slate-200 bg-white shadow-xs">
            <CardHeader className="pb-2 border-b border-slate-200">
              <CardTitle className="text-sm font-semibold">
                2. Return / Papalitan Resolution
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              {!selectedTxn ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  Select a transaction from the left panel to process a Cash
                  Refund or Item Exchange.
                </div>
              ) : selectedTxn.status === "VOIDED" ||
                selectedTxn.status === "RETURNED" ? (
                <div className="py-8 text-center text-xs text-red-700 bg-red-50 rounded border border-red-200">
                  Transaction {selectedTxn.refCode} is already{" "}
                  <strong>{selectedTxn.status}</strong> and has no returnable
                  items left.
                </div>
              ) : (
                <div className="space-y-4 text-xs">
                  <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                    <div>
                      <span className="font-mono font-bold text-slate-900">
                        {selectedTxn.refCode}
                      </span>{" "}
                      · Cashier: {selectedTxn.cashierName}
                    </div>
                    {selectedTxn.isScPwd ? (
                      <Badge
                        variant="outline"
                        className="border-emerald-200 bg-emerald-50 text-emerald-700"
                      >
                        SC/PWD Sale ({selectedTxn.scPwdName})
                      </Badge>
                    ) : null}
                  </div>

                  {/* Select returned item quantities */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">
                      Items Returned by Customer (base units)
                    </Label>
                    <div className="rounded-md border border-slate-200 divide-y divide-slate-100">
                      {selectedTxn.items.map((it) => (
                        <div
                          key={it.id}
                          className="p-2.5 flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-semibold text-slate-900">
                              {it.brandName} {it.dosage}
                              {it.isColdChain ? (
                                <Badge
                                  variant="outline"
                                  className="ml-1.5 text-[10px] border-amber-200 bg-amber-50 text-amber-800"
                                >
                                  Cold-Chain
                                </Badge>
                              ) : null}
                            </div>
                            <div className="text-slate-500 font-mono text-[11px]">
                              Batch {it.batchNumber} · Returnable:{" "}
                              {it.returnableQty} {it.baseUnit}(s) · Paid{" "}
                              {formatPeso(it.subtotal / it.qtyDeducted)}/unit
                            </div>
                          </div>
                          <Input
                            type="number"
                            min={0}
                            max={it.returnableQty}
                            disabled={it.returnableQty === 0}
                            value={returnQtyMap[it.id] ?? 0}
                            onChange={(e) =>
                              setReturnQtyMap((prev) => ({
                                ...prev,
                                [it.id]: Math.min(
                                  it.returnableQty,
                                  Math.max(0, Number(e.target.value) || 0)
                                ),
                              }))
                            }
                            className="w-20 h-8 font-mono text-right"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Resolution Type Toggle */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setResolutionType("EXCHANGE")}
                      className={`rounded-md border px-3 py-2 font-semibold flex items-center justify-center gap-1.5 ${
                        resolutionType === "EXCHANGE"
                          ? "border-amber-500 bg-amber-50 text-amber-900"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      Exchange (&ldquo;Papalitan&rdquo;)
                    </button>
                    <button
                      type="button"
                      onClick={() => setResolutionType("REFUND")}
                      className={`rounded-md border px-3 py-2 font-semibold flex items-center justify-center gap-1.5 ${
                        resolutionType === "REFUND"
                          ? "border-red-500 bg-red-50 text-red-900"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Cash Refund
                    </button>
                  </div>

                  {resolutionType === "EXCHANGE" ? (
                    <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50/40 p-3">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800">
                          Replacement Medicine(s) (FEFO Auto-Picked)
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={addExchangeRow}
                          className="h-7 text-xs bg-white"
                        >
                          + Add Replacement
                        </Button>
                      </div>
                      {exchangeList.map((ex, idx) => (
                        <div key={idx} className="flex gap-2 items-center">
                          <select
                            value={ex.productId}
                            onChange={(e) =>
                              setExchangeList((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, productId: e.target.value }
                                    : row
                                )
                              )
                            }
                            className="flex-1 h-8 rounded border border-slate-300 bg-white px-2 text-xs"
                          >
                            {catalog
                              .filter((c) => c.sellableQty > 0)
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.brandName} ({p.dosage}) —{" "}
                                  {formatPeso(p.sellingPrice)}/{p.baseUnit} (
                                  {p.sellableQty} avail)
                                </option>
                              ))}
                          </select>
                          <Input
                            type="number"
                            min={1}
                            value={ex.qtyBaseUnits}
                            onChange={(e) =>
                              setExchangeList((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? {
                                        ...row,
                                        qtyBaseUnits: Math.max(
                                          1,
                                          Number(e.target.value) || 1
                                        ),
                                      }
                                    : row
                                )
                              )
                            }
                            className="w-20 h-8 font-mono bg-white"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setExchangeList((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="h-8 text-red-600"
                          >
                            Remove
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {/* Restock Safety Decision */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">
                      Pharmacist Restock Decision
                    </Label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setRestocked(true)}
                        className={`rounded-md border px-3 py-2 text-left ${
                          restocked
                            ? "border-[#059669] bg-emerald-50 text-emerald-900"
                            : "border-slate-200 bg-white text-slate-700"
                        }`}
                      >
                        <div className="font-semibold">
                          Return to Sellable Stock
                        </div>
                        <div className="text-[11px] opacity-80">
                          Unopened, intact blister/seal, non-cold-chain
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRestocked(false)}
                        className={`rounded-md border px-3 py-2 text-left ${
                          !restocked
                            ? "border-[#DC2626] bg-red-50 text-red-900"
                            : "border-slate-200 bg-white text-slate-700"
                        }`}
                      >
                        <div className="font-semibold">
                          Quarantine / Damaged
                        </div>
                        <div className="text-[11px] opacity-80">
                          Financial adjustment only; do not restock
                        </div>
                      </button>
                    </div>
                    {hasColdChain && restocked ? (
                      <div className="flex items-center gap-1.5 rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-red-700">
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                        Warning: Selection includes a cold-chain medicine.
                        Quarantine is strongly recommended.
                      </div>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Reason *</Label>
                      <Input
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="e.g. Wrong dosage bought / Unopened swap"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Adjustment Payment Method</Label>
                      <div className="flex gap-1.5">
                        <select
                          value={paymentMethod}
                          onChange={(e) =>
                            setPaymentMethod(
                              e.target.value as "CASH" | "GCASH" | "MAYA"
                            )
                          }
                          className="h-9 rounded border border-slate-300 bg-white px-2 text-xs"
                        >
                          <option value="CASH">Cash Drawer</option>
                          <option value="GCASH">GCash</option>
                          <option value="MAYA">Maya</option>
                        </select>
                        {paymentMethod !== "CASH" ? (
                          <Input
                            value={paymentRef}
                            onChange={(e) => setPaymentRef(e.target.value)}
                            placeholder="Ref #"
                            className="font-mono h-9 text-xs"
                          />
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Financial Summary */}
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 flex items-center justify-between">
                    <div className="space-y-0.5">
                      <div>
                        Returned Value:{" "}
                        <strong className="font-mono">
                          {formatPeso(returnedValue)}
                        </strong>
                      </div>
                      {resolutionType === "EXCHANGE" ? (
                        <div>
                          Replacement Value:{" "}
                          <strong className="font-mono">
                            {formatPeso(exchangeValue)}
                          </strong>
                        </div>
                      ) : null}
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] uppercase text-slate-500 font-semibold">
                        {netAdjustment > 0
                          ? "Collect from Customer"
                          : netAdjustment < 0
                            ? "Refund to Customer"
                            : "Even Swap"}
                      </div>
                      <div
                        className={`text-xl font-bold font-mono tabular-nums ${
                          netAdjustment > 0
                            ? "text-emerald-700"
                            : netAdjustment < 0
                              ? "text-red-700"
                              : "text-slate-900"
                        }`}
                      >
                        {formatPeso(Math.abs(netAdjustment))}
                      </div>
                    </div>
                  </div>

                  <Button
                    type="button"
                    disabled={
                      selectedReturnItems.length === 0 ||
                      reason.trim().length < 3 ||
                      (resolutionType === "EXCHANGE" &&
                        exchangeList.length === 0)
                    }
                    onClick={() => {
                      setSubmitError(null);
                      setPinModalOpen(true);
                    }}
                    className="w-full bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                  >
                    <Lock className="h-3.5 w-3.5 mr-1.5" />
                    Authorize with Pharmacist / Admin PIN
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Recent Returns Table */}
      <Card className="border-slate-200 bg-white shadow-xs">
        <CardHeader className="py-3 px-4 border-b border-slate-200">
          <CardTitle className="text-sm font-semibold">
            Recent Returns &amp; Exchanges Log
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead className="text-xs">Return Ref</TableHead>
                <TableHead className="text-xs">Original TXN</TableHead>
                <TableHead className="text-xs">Resolution</TableHead>
                <TableHead className="text-xs">Stock Decision</TableHead>
                <TableHead className="text-xs">Approved By</TableHead>
                <TableHead className="text-xs text-right">
                  Net Adjustment
                </TableHead>
                <TableHead className="text-xs">Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentReturns.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs font-semibold">
                    {r.returnRefCode}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-slate-600">
                    {r.originalRefCode}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${
                        r.type === "EXCHANGE"
                          ? "border-amber-200 bg-amber-50 text-amber-800"
                          : "border-red-200 bg-red-50 text-red-700"
                      }`}
                    >
                      {r.type}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {r.restocked ? (
                      <Badge
                        variant="outline"
                        className="text-[10px] border-emerald-200 bg-emerald-50 text-emerald-700"
                      >
                        Restocked
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="text-[10px] border-red-200 bg-red-50 text-red-700"
                      >
                        Quarantined
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-slate-700">
                    {r.approvedByName}
                  </TableCell>
                  <TableCell
                    className={`text-right font-mono text-xs font-semibold tabular-nums ${
                      r.amountAdjusted < 0
                        ? "text-red-700"
                        : r.amountAdjusted > 0
                          ? "text-emerald-700"
                          : "text-slate-700"
                    }`}
                  >
                    {r.amountAdjusted < 0
                      ? `-${formatPeso(Math.abs(r.amountAdjusted))}`
                      : formatPeso(r.amountAdjusted)}
                  </TableCell>
                  <TableCell className="text-xs text-slate-500">
                    {formatManilaDateTime(r.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Pharmacist PIN Modal */}
      <Dialog open={pinModalOpen} onOpenChange={setPinModalOpen}>
        <DialogContent className="sm:max-w-sm bg-white border-slate-200">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-[#D97706]" />
              Pharmacist / Admin PIN Required
            </DialogTitle>
            <DialogDescription className="text-xs">
              Enter 4-digit PIN (e.g. Pharmacist 5678 or Admin 1234) to commit{" "}
              {resolutionType.toLowerCase()}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitWithPin} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="ret-pin">4-Digit PIN</Label>
              <Input
                id="ret-pin"
                type="password"
                maxLength={4}
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="••••"
                className="font-mono text-center text-lg tracking-[0.5em]"
                autoFocus
                required
              />
            </div>
            {submitError ? (
              <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {submitError}
              </div>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPinModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-[#059669] hover:bg-[#047857] text-white"
              >
                {submitting ? "Approving..." : "Approve & Commit"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
