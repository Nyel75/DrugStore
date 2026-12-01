"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Barcode,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatPeso } from "@/lib/format";
import { computeCartTotals, round2 } from "@/lib/pricing";
import { ManualReceiptModal } from "./manual-receipt-modal";
import { ScPwdModal } from "./sc-pwd-modal";
import { ShiftSummarySheet } from "./shift-summary-sheet";
import type {
  BarcodeOption,
  CartItem,
  LookupProduct,
  ReceiptData,
  ScPwdMetadata,
} from "./types";

const DEFAULT_SC_PWD: ScPwdMetadata = {
  enabled: false,
  customerName: "",
  idNumber: "",
  type: "SC",
  prescriptionNote: "",
};

type PaymentMethod = "CASH" | "GCASH" | "MAYA" | "BANK_TRANSFER";

export function PosWorkspace() {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const paymentInputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const [catalog, setCatalog] = useState<LookupProduct[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [scanFeedback, setScanFeedback] = useState<{
    type: "ok" | "warn" | "error";
    text: string;
  } | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [scPwd, setScPwd] = useState<ScPwdMetadata>(DEFAULT_SC_PWD);
  const [scModalOpen, setScModalOpen] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [cashTenderedStr, setCashTenderedStr] = useState("");
  const [paymentRef, setPaymentRef] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [shiftOpen, setShiftOpen] = useState(false);

  const loadCatalog = useCallback(async (q = "") => {
    try {
      const res = await fetch(
        `/api/pos/lookup?q=${encodeURIComponent(q.trim())}`
      );
      if (res.ok) {
        const data = await res.json();
        setCatalog(data.results ?? []);
      }
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog("");
    searchInputRef.current?.focus();
  }, [loadCatalog]);

  // Debounced live search when typing product names
  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCatalog(query);
    }, 150);
    return () => clearTimeout(timer);
  }, [query, loadCatalog]);

  const getReservedBaseUnits = useCallback(
    (productId: string, currentCart: CartItem[]) =>
      currentCart
        .filter((c) => c.productId === productId)
        .reduce((sum, c) => sum + c.qtyUnits * c.unitMultiplier, 0),
    []
  );

  const addProductUnitToCart = useCallback(
    (product: LookupProduct, option: BarcodeOption | null) => {
      const unitMultiplier = option?.unitMultiplier ?? 1;
      const unitLabel = option?.label ?? `Piece (1 ${product.baseUnit})`;
      const baseUnitPrice =
        option?.unitPriceOverride !== null &&
        option?.unitPriceOverride !== undefined
          ? round2(option.unitPriceOverride / unitMultiplier)
          : product.sellingPrice;
      const barcodeScanned = option?.barcode ?? null;
      const key = `${product.id}:${unitMultiplier}`;

      setCart((prev) => {
        const alreadyReserved = getReservedBaseUnits(product.id, prev);
        if (alreadyReserved + unitMultiplier > product.sellableQty) {
          setScanFeedback({
            type: "error",
            text: `Insufficient non-expired stock for ${product.brandName}: ${product.sellableQty} ${product.baseUnit}(s) sellable.`,
          });
          return prev;
        }

        setScanFeedback({
          type: "ok",
          text: `Added ${product.brandName} — ${unitLabel}`,
        });

        const existingIdx = prev.findIndex((c) => c.key === key);
        if (existingIdx >= 0) {
          return prev.map((item, idx) =>
            idx === existingIdx
              ? { ...item, qtyUnits: item.qtyUnits + 1 }
              : item
          );
        }

        return [
          ...prev,
          {
            key,
            productId: product.id,
            brandName: product.brandName,
            genericName: product.genericName,
            dosage: product.dosage,
            baseUnit: product.baseUnit,
            barcodeScanned,
            unitLabel,
            unitMultiplier,
            qtyUnits: 1,
            baseUnitPrice,
            isVatExemptEligible: product.isVatExemptEligible,
            isColdChain: product.isColdChain,
            sellableQty: product.sellableQty,
          },
        ];
      });
    },
    [getReservedBaseUnits]
  );

  async function handleBarcodeOrSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    setCheckoutError(null);
    const res = await fetch(
      `/api/pos/lookup?q=${encodeURIComponent(trimmed)}`
    );
    if (!res.ok) return;
    const data: {
      exactMatch: { product: LookupProduct; barcode: BarcodeOption } | null;
      results: LookupProduct[];
    } = await res.json();

    if (data.exactMatch) {
      addProductUnitToCart(data.exactMatch.product, data.exactMatch.barcode);
      setQuery("");
      searchInputRef.current?.focus();
      return;
    }

    if (data.results.length === 1) {
      const only = data.results[0];
      addProductUnitToCart(only, only.barcodes[0] ?? null);
      setQuery("");
      searchInputRef.current?.focus();
      return;
    }

    setCatalog(data.results);
    if (data.results.length === 0) {
      setScanFeedback({
        type: "warn",
        text: `No medicine or barcode matched "${trimmed}".`,
      });
    }
  }

  function updateLineQty(key: string, delta: number) {
    setCart((prev) => {
      const target = prev.find((c) => c.key === key);
      if (!target) return prev;
      const nextQty = target.qtyUnits + delta;
      if (nextQty <= 0) {
        return prev.filter((c) => c.key !== key);
      }
      if (delta > 0) {
        const otherReserved = prev
          .filter((c) => c.productId === target.productId && c.key !== key)
          .reduce((sum, c) => sum + c.qtyUnits * c.unitMultiplier, 0);
        if (
          otherReserved + nextQty * target.unitMultiplier >
          target.sellableQty
        ) {
          setScanFeedback({
            type: "error",
            text: `Max sellable stock reached for ${target.brandName} (${target.sellableQty} ${target.baseUnit}s).`,
          });
          return prev;
        }
      }
      return prev.map((c) => (c.key === key ? { ...c, qtyUnits: nextQty } : c));
    });
  }

  const totals = useMemo(
    () =>
      computeCartTotals(
        cart.map((c) => ({
          unitPrice: c.baseUnitPrice,
          qtyBaseUnits: c.qtyUnits * c.unitMultiplier,
          isVatExemptEligible: c.isVatExemptEligible,
        })),
        scPwd.enabled
      ),
    [cart, scPwd.enabled]
  );

  const cashTenderedNum =
    cashTenderedStr.trim() === ""
      ? totals.netAmount
      : Number.parseFloat(cashTenderedStr);
  const changeDue =
    paymentMethod === "CASH" && !Number.isNaN(cashTenderedNum)
      ? round2(Math.max(0, cashTenderedNum - totals.netAmount))
      : 0;

  const canPay =
    cart.length > 0 &&
    !submitting &&
    (paymentMethod === "CASH"
      ? !Number.isNaN(cashTenderedNum) &&
        cashTenderedNum + 0.001 >= totals.netAmount
      : paymentRef.trim().length > 0);

  const handleCheckout = useCallback(async () => {
    if (!canPay) return;
    setCheckoutError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/pos/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((c) => ({
            productId: c.productId,
            barcodeScanned: c.barcodeScanned,
            unitLabel: c.unitLabel,
            unitMultiplier: c.unitMultiplier,
            qtyUnits: c.qtyUnits,
          })),
          paymentMethod,
          cashTendered:
            paymentMethod === "CASH" ? cashTenderedNum : undefined,
          paymentReference:
            paymentMethod !== "CASH" ? paymentRef.trim() : undefined,
          isScPwd: scPwd.enabled,
          scPwdName: scPwd.enabled ? scPwd.customerName : undefined,
          scPwdId: scPwd.enabled ? scPwd.idNumber : undefined,
          scPwdType: scPwd.enabled ? scPwd.type : undefined,
          prescriptionNote: scPwd.enabled ? scPwd.prescriptionNote : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setCheckoutError(json.error ?? "Checkout failed.");
        return;
      }
      setReceipt(json.receipt);
      setCart([]);
      setScPwd(DEFAULT_SC_PWD);
      setCashTenderedStr("");
      setPaymentRef("");
      setScanFeedback(null);
      await loadCatalog(query);
    } catch {
      setCheckoutError("Network error while completing payment.");
    } finally {
      setSubmitting(false);
    }
  }, [
    canPay,
    cart,
    cashTenderedNum,
    loadCatalog,
    paymentMethod,
    paymentRef,
    query,
    scPwd,
  ]);

  // Global keyboard-first shortcuts: F1, F2, F4, Enter
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (receipt || scModalOpen || shiftOpen) return;

      if (e.key === "F1") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === "F2") {
        e.preventDefault();
        setScModalOpen(true);
      } else if (e.key === "F4") {
        e.preventDefault();
        paymentInputRef.current?.focus();
        paymentInputRef.current?.select();
      } else if (
        e.key === "Enter" &&
        document.activeElement === paymentInputRef.current &&
        canPay
      ) {
        e.preventDefault();
        void handleCheckout();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canPay, handleCheckout, receipt, scModalOpen, shiftOpen]);

  function handleDoneNextCustomer() {
    setReceipt(null);
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 50);
  }

  return (
    <div className="space-y-3">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-900 text-sm">
            Cashier POS Counter
          </span>
          <span className="hidden md:inline text-slate-400">|</span>
          <span className="hidden md:inline">
            <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-300 font-mono text-[11px]">
              F1
            </kbd>{" "}
            Barcode
          </span>
          <span className="hidden md:inline">
            <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-300 font-mono text-[11px]">
              F2
            </kbd>{" "}
            SC/PWD
          </span>
          <span className="hidden md:inline">
            <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-300 font-mono text-[11px]">
              F4
            </kbd>{" "}
            Payment
          </span>
          <span className="hidden md:inline">
            <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-300 font-mono text-[11px]">
              Enter
            </kbd>{" "}
            Scan / Pay
          </span>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setShiftOpen(true)}
          className="bg-white border-slate-300 text-xs"
        >
          <Wallet className="h-3.5 w-3.5 mr-1.5 text-[#059669]" />
          My Shift Summary
        </Button>
      </div>

      {/* 3-Zone Layout: Left 65% (8 cols) | Right 35% (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT ZONE (65%) */}
        <div className="lg:col-span-8 space-y-4">
          {/* Barcode & Medicine Search Card */}
          <Card className="border-slate-200 bg-white shadow-xs">
            <CardContent className="p-3 space-y-3">
              <form onSubmit={handleBarcodeOrSearchSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <Barcode className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    ref={searchInputRef}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Scan USB/Bluetooth barcode or type generic / brand name (F1)..."
                    className="pl-9 h-10 text-sm bg-slate-50 border-slate-300 focus-visible:bg-white"
                  />
                </div>
                <Button
                  type="submit"
                  variant="outline"
                  className="h-10 px-4 border-slate-300"
                >
                  <Search className="h-4 w-4 mr-1.5" />
                  Lookup
                </Button>
              </form>

              {scanFeedback ? (
                <div
                  className={`rounded-md px-3 py-1.5 text-xs font-medium border ${
                    scanFeedback.type === "ok"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : scanFeedback.type === "warn"
                        ? "bg-amber-50 border-amber-200 text-amber-800"
                        : "bg-red-50 border-red-200 text-red-700"
                  }`}
                >
                  {scanFeedback.text}
                </div>
              ) : null}

              {/* Quick Medicine / Multi-Unit Selector */}
              <div className="max-h-56 overflow-y-auto rounded-md border border-slate-200 divide-y divide-slate-100">
                {loadingCatalog ? (
                  <div className="p-4 text-xs text-slate-500 text-center">
                    Loading medicines...
                  </div>
                ) : catalog.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 text-center">
                    No matching medicines found.
                  </div>
                ) : (
                  catalog.map((p) => {
                    const outOfStock = p.sellableQty === 0;
                    const lowStock =
                      p.sellableQty > 0 && p.sellableQty <= p.reorderLevel;

                    return (
                      <div
                        key={p.id}
                        className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-sm text-slate-900">
                              {p.brandName}
                            </span>
                            <span className="text-xs text-slate-600">
                              ({p.genericName} · {p.dosage})
                            </span>
                            {p.isVatExemptEligible ? (
                              <Badge
                                variant="outline"
                                className="text-[10px] border-emerald-200 bg-emerald-50 text-emerald-700"
                              >
                                SC/PWD Eligible
                              </Badge>
                            ) : null}
                            {outOfStock ? (
                              <Badge
                                variant="outline"
                                className="text-[10px] border-red-200 bg-red-50 text-red-700"
                              >
                                Out of Stock
                              </Badge>
                            ) : lowStock ? (
                              <Badge
                                variant="outline"
                                className="text-[10px] border-amber-200 bg-amber-50 text-amber-800"
                              >
                                Low: {p.sellableQty} {p.baseUnit}s
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="text-[10px] border-emerald-200 bg-emerald-50 text-emerald-700"
                              >
                                {p.sellableQty} {p.baseUnit}s
                              </Badge>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                            Base: {formatPeso(p.sellingPrice)}/{p.baseUnit}
                            {p.nearestExpiry
                              ? ` · FEFO Next Exp: ${p.nearestExpiry}`
                              : ""}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          {p.barcodes.length > 0 ? (
                            p.barcodes.map((b) => (
                              <Button
                                key={b.id}
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={
                                  outOfStock ||
                                  getReservedBaseUnits(p.id, cart) +
                                    b.unitMultiplier >
                                    p.sellableQty
                                }
                                onClick={() => addProductUnitToCart(p, b)}
                                className="h-7 px-2.5 text-[11px] border-slate-300 bg-white hover:bg-slate-100"
                              >
                                + {b.unitMultiplier === 1 ? "Piece" : `×${b.unitMultiplier}`}
                              </Button>
                            ))
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={outOfStock}
                              onClick={() => addProductUnitToCart(p, null)}
                              className="h-7 px-2.5 text-[11px]"
                            >
                              + Add
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </CardContent>
          </Card>

          {/* Itemized Cart Table */}
          <Card className="border-slate-200 bg-white shadow-xs">
            <CardHeader className="py-3 px-4 border-b border-slate-200 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-semibold text-slate-900">
                Active Cart ({cart.length} line{cart.length === 1 ? "" : "s"})
              </CardTitle>
              {cart.length > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setCart([])}
                  className="h-7 text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
                >
                  Clear Cart
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 hover:bg-slate-50">
                    <TableHead className="text-xs">Item / Generic</TableHead>
                    <TableHead className="text-xs">Unit</TableHead>
                    <TableHead className="text-xs text-center">Qty</TableHead>
                    <TableHead className="text-xs text-right">
                      Unit Price
                    </TableHead>
                    <TableHead className="text-xs text-center">Tag</TableHead>
                    <TableHead className="text-xs text-right">
                      Subtotal
                    </TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cart.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={7}
                        className="h-36 text-center text-xs text-slate-500"
                      >
                        Cart is empty. Scan a box, blister, or piece barcode to
                        begin checkout. Inventory is only deducted on{" "}
                        <strong>Confirm Payment</strong>.
                      </TableCell>
                    </TableRow>
                  ) : (
                    cart.map((item, idx) => {
                      const linePricing = totals.lines[idx];
                      const packPrice = round2(
                        item.baseUnitPrice * item.unitMultiplier
                      );
                      return (
                        <TableRow key={item.key}>
                          <TableCell className="py-2.5">
                            <div className="font-semibold text-sm text-slate-900">
                              {item.brandName}{" "}
                              <span className="font-normal text-xs text-slate-500">
                                {item.dosage}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500">
                              {item.genericName}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-slate-700">
                            <div>{item.unitLabel}</div>
                            <div className="font-mono text-[10px] text-slate-500">
                              Deducts {item.qtyUnits * item.unitMultiplier}{" "}
                              {item.baseUnit}(s)
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center justify-center gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-7 w-7 border-slate-300"
                                onClick={() => updateLineQty(item.key, -1)}
                              >
                                <Minus className="h-3 w-3" />
                              </Button>
                              <span className="w-8 text-center font-mono text-sm font-semibold tabular-nums">
                                {item.qtyUnits}
                              </span>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-7 w-7 border-slate-300"
                                onClick={() => updateLineQty(item.key, 1)}
                              >
                                <Plus className="h-3 w-3" />
                              </Button>
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">
                            {formatPeso(packPrice)}
                          </TableCell>
                          <TableCell className="text-center">
                            {scPwd.enabled ? (
                              item.isVatExemptEligible ? (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] border-emerald-200 bg-emerald-50 text-emerald-700"
                                >
                                  VAT-Ex 20%
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] border-amber-200 bg-amber-50 text-amber-800"
                                >
                                  Non-Exempt
                                </Badge>
                              )
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                Regular
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-mono text-sm font-semibold tabular-nums">
                            {formatPeso(linePricing?.netSubtotal ?? 0)}
                          </TableCell>
                          <TableCell>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() =>
                                updateLineQty(item.key, -item.qtyUnits)
                              }
                              className="h-7 w-7 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>

        {/* RIGHT ZONE (35%): Sticky Checkout Panel */}
        <div className="lg:col-span-4 lg:sticky lg:top-18">
          <Card className="border-slate-200 bg-white shadow-xs">
            <CardHeader className="pb-3 border-b border-slate-200">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm font-semibold text-slate-900">
                  Checkout Summary
                </CardTitle>
                <Button
                  type="button"
                  size="sm"
                  variant={scPwd.enabled ? "default" : "outline"}
                  onClick={() => setScModalOpen(true)}
                  className={
                    scPwd.enabled
                      ? "h-7 text-xs bg-[#059669] hover:bg-[#047857] text-white"
                      : "h-7 text-xs border-slate-300"
                  }
                >
                  <ShieldCheck className="h-3.5 w-3.5 mr-1" />
                  {scPwd.enabled
                    ? `${scPwd.type} Discount Active`
                    : "SC / PWD (F2)"}
                </Button>
              </div>
              {scPwd.enabled ? (
                <div className="mt-2 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-900">
                  <div className="font-semibold">
                    {scPwd.customerName} ({scPwd.idNumber})
                  </div>
                  {scPwd.prescriptionNote ? (
                    <div className="text-[11px] text-emerald-700">
                      {scPwd.prescriptionNote}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </CardHeader>

            <CardContent className="p-4 space-y-4">
              {/* Tax & Discount Breakdown */}
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Total Sales (VAT-Inclusive)</span>
                  <span className="font-mono tabular-nums font-medium">
                    {formatPeso(totals.grossAmount)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Less: 12% VAT (SC/PWD Exempt)</span>
                  <span className="font-mono tabular-nums font-medium">
                    -{formatPeso(totals.lessVatAmount)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Net of VAT</span>
                  <span className="font-mono tabular-nums font-medium">
                    {formatPeso(totals.netOfVat)}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span>Less: 20% SC/PWD Discount</span>
                  <span className="font-mono tabular-nums font-semibold">
                    -{formatPeso(totals.discountAmount)}
                  </span>
                </div>
              </div>

              <Separator />

              {/* Grand Total */}
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-semibold text-slate-700">
                  Grand Total
                </span>
                <span className="text-3xl font-bold font-mono tabular-nums text-slate-900">
                  {formatPeso(totals.netAmount)}
                </span>
              </div>

              {/* Payment Method Toggle */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  Payment Method
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ["CASH", "Cash"],
                      ["GCASH", "GCash"],
                      ["MAYA", "Maya"],
                      ["BANK_TRANSFER", "Bank Transfer"],
                    ] as const
                  ).map(([method, label]) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => {
                        setPaymentMethod(method);
                        setCheckoutError(null);
                      }}
                      className={`rounded-md border px-2.5 py-2 text-xs font-semibold transition-colors ${
                        paymentMethod === method
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {paymentMethod === "CASH" ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">
                      Cash Tendered (F4)
                    </span>
                    <span className="text-slate-500">
                      Blank = Exact ({formatPeso(totals.netAmount)})
                    </span>
                  </div>
                  <Input
                    ref={paymentInputRef}
                    type="number"
                    step="0.01"
                    min="0"
                    value={cashTenderedStr}
                    onChange={(e) => setCashTenderedStr(e.target.value)}
                    placeholder={totals.netAmount.toFixed(2)}
                    className="h-10 font-mono text-base font-semibold tabular-nums"
                  />
                  <div className="grid grid-cols-4 gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setCashTenderedStr(totals.netAmount.toFixed(2))
                      }
                      className="h-7 text-xs font-mono"
                    >
                      Exact
                    </Button>
                    {[100, 500, 1000].map((bill) => (
                      <Button
                        key={bill}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setCashTenderedStr(String(bill))}
                        className="h-7 text-xs font-mono"
                      >
                        ₱{bill}
                      </Button>
                    ))}
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-600">
                      Change Due
                    </span>
                    <span className="font-mono text-base font-bold tabular-nums text-[#059669]">
                      {formatPeso(changeDue)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-700">
                    {paymentMethod} Reference Number * (F4)
                  </div>
                  <Input
                    ref={paymentInputRef}
                    value={paymentRef}
                    onChange={(e) => setPaymentRef(e.target.value)}
                    placeholder="Enter transaction / trace reference #"
                    className="h-10 font-mono text-sm"
                  />
                </div>
              )}

              {checkoutError ? (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {checkoutError}
                </div>
              ) : null}

              <Button
                type="button"
                disabled={!canPay}
                onClick={handleCheckout}
                className="w-full h-11 bg-[#059669] hover:bg-[#047857] text-white font-semibold text-sm"
              >
                {submitting
                  ? "Processing FEFO Checkout..."
                  : `Confirm Payment · ${formatPeso(totals.netAmount)}`}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      <ScPwdModal
        open={scModalOpen}
        onOpenChange={setScModalOpen}
        value={scPwd}
        onApply={setScPwd}
        onClear={() => setScPwd(DEFAULT_SC_PWD)}
      />

      <ManualReceiptModal receipt={receipt} onDone={handleDoneNextCustomer} />

      <ShiftSummarySheet
        open={shiftOpen}
        onOpenChange={setShiftOpen}
        onVoidSuccess={() => void loadCatalog(query)}
      />
    </div>
  );
}
