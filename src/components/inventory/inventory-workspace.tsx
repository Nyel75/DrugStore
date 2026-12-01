"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Barcode,
  ClipboardCheck,
  PackagePlus,
  Plus,
  Search,
  Trash2,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatPeso } from "@/lib/format";
import { formatManilaDateTime } from "@/lib/time";

interface BarcodeRow {
  id: string;
  barcode: string;
  label: string;
  unitMultiplier: number;
  unitPriceOverride: string | null;
}

interface ProductRow {
  id: string;
  genericName: string;
  brandName: string;
  dosage: string;
  form: string;
  category: string;
  baseUnit: string;
  sellingPrice: number;
  costPrice: number;
  isVatExemptEligible: boolean;
  isColdChain: boolean;
  reorderLevel: number;
  sellableQty: number;
  expiredQty: number;
  nearestExpiry: string | null;
  nearestDays: number | null;
  stockStatus: "OK" | "LOW" | "OUT";
  expiringSoon: boolean;
  barcodes: BarcodeRow[];
}

interface BatchRow {
  id: string;
  productId: string;
  batchNumber: string;
  supplierName: string | null;
  expiryDate: string;
  quantityInitial: number;
  quantityRemaining: number;
  supplierCost: number;
  receivedAt: string;
  brandName: string;
  genericName: string;
  dosage: string;
  baseUnit: string;
  isColdChain: boolean;
  daysRemaining: number;
  expiryBucket: "EXPIRED" | "30D" | "60D" | "90D" | "VALID";
}

interface AdjustmentRow {
  id: string;
  adjustmentType: string;
  quantityDelta: number;
  notes: string | null;
  createdAt: string;
  brandName: string;
  batchNumber: string;
  userName: string;
}

export function InventoryWorkspace() {
  const [search, setSearch] = useState("");
  const [productsList, setProductsList] = useState<ProductRow[]>([]);
  const [batchesList, setBatchesList] = useState<BatchRow[]>([]);
  const [adjustmentsList, setAdjustmentsList] = useState<AdjustmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Add Medicine Modal
  const [addProdOpen, setAddProdOpen] = useState(false);
  const [newProd, setNewProd] = useState({
    brandName: "",
    genericName: "",
    dosage: "",
    form: "Tablet",
    category: "General Medicine",
    baseUnit: "tablet",
    sellingPrice: "",
    costPrice: "",
    reorderLevel: "50",
    isVatExemptEligible: true,
    isColdChain: false,
    barcode: "",
    barcodeLabel: "Piece (1 Tablet)",
    unitMultiplier: "1",
  });

  // Barcodes Modal
  const [barcodeTarget, setBarcodeTarget] = useState<ProductRow | null>(null);
  const [newBarcode, setNewBarcode] = useState({
    barcode: "",
    label: "Blister (10 Tablets)",
    unitMultiplier: "10",
  });

  // Stock-In Modal
  const [stockInOpen, setStockInOpen] = useState(false);
  const [stockIn, setStockIn] = useState({
    productId: "",
    batchNumber: "",
    supplierName: "",
    expiryDate: "",
    quantityInput: "1",
    unitMultiplier: "100",
    costInput: "",
    costIsPerPack: true,
  });

  // Adjustment / Write-Off Modal
  const [adjustTarget, setAdjustTarget] = useState<BatchRow | null>(null);
  const [adjustForm, setAdjustForm] = useState({
    adjustmentType: "DAMAGED" as "DAMAGED" | "EXPIRED" | "COUNT_CORRECTION",
    quantityDelta: "-1",
    notes: "",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, batchRes] = await Promise.all([
        fetch("/api/products"),
        fetch("/api/inventory/batches"),
      ]);
      if (prodRes.ok) {
        const pj = await prodRes.json();
        setProductsList(pj.products ?? []);
      }
      if (batchRes.ok) {
        const bj = await batchRes.json();
        setBatchesList(bj.batches ?? []);
        setAdjustmentsList(bj.adjustments ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [prodRes, batchRes] = await Promise.all([
        fetch("/api/products"),
        fetch("/api/inventory/batches"),
      ]);
      if (!cancelled) {
        if (prodRes.ok) {
          const pj = await prodRes.json();
          setProductsList(pj.products ?? []);
        }
        if (batchRes.ok) {
          const bj = await batchRes.json();
          setBatchesList(bj.batches ?? []);
          setAdjustmentsList(bj.adjustments ?? []);
        }
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        brandName: newProd.brandName,
        genericName: newProd.genericName,
        dosage: newProd.dosage,
        form: newProd.form,
        category: newProd.category,
        baseUnit: newProd.baseUnit,
        sellingPrice: Number(newProd.sellingPrice),
        costPrice: Number(newProd.costPrice),
        reorderLevel: Number(newProd.reorderLevel),
        isVatExemptEligible: newProd.isVatExemptEligible,
        isColdChain: newProd.isColdChain,
        initialBarcode: newProd.barcode.trim()
          ? {
              barcode: newProd.barcode.trim(),
              label: newProd.barcodeLabel.trim(),
              unitMultiplier: Number(newProd.unitMultiplier),
            }
          : undefined,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json.error ?? "Failed to create product.");
      return;
    }
    setAddProdOpen(false);
    setNewProd({
      brandName: "",
      genericName: "",
      dosage: "",
      form: "Tablet",
      category: "General Medicine",
      baseUnit: "tablet",
      sellingPrice: "",
      costPrice: "",
      reorderLevel: "50",
      isVatExemptEligible: true,
      isColdChain: false,
      barcode: "",
      barcodeLabel: "Piece (1 Tablet)",
      unitMultiplier: "1",
    });
    await loadData();
  }

  async function handleAddBarcode(e: React.FormEvent) {
    e.preventDefault();
    if (!barcodeTarget) return;
    setErrorMsg(null);
    const res = await fetch(`/api/products/${barcodeTarget.id}/barcodes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        barcode: newBarcode.barcode,
        label: newBarcode.label,
        unitMultiplier: Number(newBarcode.unitMultiplier),
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json.error ?? "Failed to assign barcode.");
      return;
    }
    setNewBarcode({ barcode: "", label: "Blister (10)", unitMultiplier: "10" });
    await loadData();
    setBarcodeTarget(null);
  }

  async function handleDeleteBarcode(productId: string, barcodeId: string) {
    await fetch(`/api/products/${productId}/barcodes/${barcodeId}`, {
      method: "DELETE",
    });
    await loadData();
    setBarcodeTarget(null);
  }

  async function handleStockInSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const res = await fetch("/api/inventory/batches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: stockIn.productId,
        batchNumber: stockIn.batchNumber,
        supplierName: stockIn.supplierName,
        expiryDate: stockIn.expiryDate,
        quantityInput: Number(stockIn.quantityInput),
        unitMultiplier: Number(stockIn.unitMultiplier),
        costInput: Number(stockIn.costInput),
        costIsPerPack: stockIn.costIsPerPack,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json.error ?? "Failed to log stock-in.");
      return;
    }
    setStockInOpen(false);
    await loadData();
  }

  async function handleAdjustmentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustTarget) return;
    setErrorMsg(null);
    const res = await fetch("/api/inventory/adjustments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        batchId: adjustTarget.id,
        adjustmentType: adjustForm.adjustmentType,
        quantityDelta: Number(adjustForm.quantityDelta),
        notes: adjustForm.notes,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json.error ?? "Failed to record adjustment.");
      return;
    }
    setAdjustTarget(null);
    await loadData();
  }

  async function handleDeleteProduct() {
    if (!deleteTarget) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setDeleting(true);
    try {
      const res = await fetch(`/api/products/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Failed to delete medicine.");
        setDeleteTarget(null);
        return;
      }
      setSuccessMsg(json.message ?? `${deleteTarget.brandName} removed.`);
      setDeleteTarget(null);
      await loadData();
    } catch {
      setErrorMsg("Network error while deleting medicine.");
    } finally {
      setDeleting(false);
    }
  }

  const q = search.trim().toLowerCase();
  const filteredProducts = productsList.filter((p) => {
    if (!q) return true;
    return (
      p.brandName.toLowerCase().includes(q) ||
      p.genericName.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.barcodes.some((b) => b.barcode.toLowerCase().includes(q))
    );
  });

  const filteredBatches = batchesList.filter((b) => {
    if (!q) return true;
    return (
      b.brandName.toLowerCase().includes(q) ||
      b.genericName.toLowerCase().includes(q) ||
      b.batchNumber.toLowerCase().includes(q)
    );
  });

  const selectedStockInProduct = productsList.find(
    (p) => p.id === stockIn.productId
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Inventory &amp; FEFO Batch Management
          </h1>
          <p className="text-xs text-slate-600">
            All stock is stored in smallest base units and dispensed strictly by
            soonest expiration date (FEFO).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setErrorMsg(null);
              setStockIn((prev) => ({
                ...prev,
                productId: productsList[0]?.id ?? "",
              }));
              setStockInOpen(true);
            }}
            className="h-9 px-3.5 bg-white border-slate-300 text-slate-800 hover:bg-slate-50 text-xs font-medium"
          >
            <PackagePlus className="h-3.5 w-3.5 mr-1.5 text-[#059669]" />
            Receive Delivery (Stock-In)
          </Button>
          <Button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setAddProdOpen(true);
            }}
            className="h-9 px-3.5 bg-[#059669] hover:bg-[#047857] text-white text-xs font-medium"
          >
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            Add Medicine
          </Button>
        </div>
      </div>

      <div className="relative max-w-md">
        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search medicine, generic name, barcode, or lot #..."
          className="pl-9 bg-white border-slate-300 text-sm"
        />
      </div>

      {errorMsg ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {errorMsg}
        </div>
      ) : null}

      {successMsg ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {successMsg}
        </div>
      ) : null}

      <Tabs defaultValue="catalog">
        <TabsList className="bg-white border border-slate-200">
          <TabsTrigger value="catalog" className="text-xs">
            Catalog &amp; Multi-Unit Barcodes ({filteredProducts.length})
          </TabsTrigger>
          <TabsTrigger value="batches" className="text-xs">
            FEFO Batches &amp; Expiry ({filteredBatches.length})
          </TabsTrigger>
          <TabsTrigger value="adjustments" className="text-xs">
            Stock Adjustment Log ({adjustmentsList.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="catalog" className="mt-3">
          <Card className="border-slate-200 bg-white shadow-xs">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50">
                    <TableHead className="text-xs">Medicine</TableHead>
                    <TableHead className="text-xs">Base Unit Price</TableHead>
                    <TableHead className="text-xs">Sellable Stock</TableHead>
                    <TableHead className="text-xs">Compliance</TableHead>
                    <TableHead className="text-xs">Barcodes (Box / Piece)</TableHead>
                    <TableHead className="text-xs text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-xs text-slate-500">
                        Loading inventory...
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredProducts.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>
                          <div className="font-semibold text-sm text-slate-900">
                            {p.brandName}{" "}
                            <span className="font-normal text-xs text-slate-500">
                              {p.dosage} {p.form}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600">
                            {p.genericName} · {p.category}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          <div>
                            Sell: <strong>{formatPeso(p.sellingPrice)}</strong>/
                            {p.baseUnit}
                          </div>
                          <div className="text-slate-500">
                            Cost: {formatPeso(p.costPrice)}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {p.stockStatus === "OUT" ? (
                              <Badge
                                variant="outline"
                                className="border-red-200 bg-red-50 text-red-700 text-[11px]"
                              >
                                Out of Stock (0)
                              </Badge>
                            ) : p.stockStatus === "LOW" ? (
                              <Badge
                                variant="outline"
                                className="border-amber-200 bg-amber-50 text-amber-800 text-[11px]"
                              >
                                Low: {p.sellableQty} {p.baseUnit}s
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px]"
                              >
                                {p.sellableQty} {p.baseUnit}s
                              </Badge>
                            )}
                            {p.expiredQty > 0 ? (
                              <Badge
                                variant="outline"
                                className="border-red-200 bg-red-50 text-red-700 text-[10px]"
                              >
                                {p.expiredQty} expired
                              </Badge>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Reorder &le; {p.reorderLevel}
                            {p.nearestExpiry ? ` · Next Exp ${p.nearestExpiry}` : ""}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="flex flex-col gap-1">
                            {p.isVatExemptEligible ? (
                              <Badge
                                variant="outline"
                                className="w-fit text-[10px] border-emerald-200 bg-emerald-50 text-emerald-700"
                              >
                                SC/PWD Eligible
                              </Badge>
                            ) : (
                              <span className="text-[11px] text-slate-500">
                                Standard VAT
                              </span>
                            )}
                            {p.isColdChain ? (
                              <Badge
                                variant="outline"
                                className="w-fit text-[10px] border-amber-200 bg-amber-50 text-amber-800"
                              >
                                Cold-Chain
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {p.barcodes.map((b) => (
                              <span
                                key={b.id}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-700"
                              >
                                {b.barcode} (×{b.unitMultiplier})
                              </span>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setBarcodeTarget(p)}
                              className="h-8 px-2.5 text-xs font-medium bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
                            >
                              <Barcode className="h-3.5 w-3.5 mr-1 text-slate-500" />
                              Barcodes
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setStockIn((prev) => ({
                                  ...prev,
                                  productId: p.id,
                                  costInput: String(p.costPrice),
                                  unitMultiplier: "1",
                                }));
                                setStockInOpen(true);
                              }}
                              className="h-8 px-2.5 text-xs font-medium bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
                            >
                              <Plus className="h-3.5 w-3.5 mr-1 text-[#059669]" />
                              Stock
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              aria-label={`Delete ${p.brandName}`}
                              title={`Delete ${p.brandName}`}
                              onClick={() => {
                                setErrorMsg(null);
                                setSuccessMsg(null);
                                setDeleteTarget(p);
                              }}
                              className="h-8 w-8 bg-white border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 hover:border-red-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="batches" className="mt-3">
          <Card className="border-slate-200 bg-white shadow-xs">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50">
                    <TableHead className="text-xs">Medicine</TableHead>
                    <TableHead className="text-xs">Batch / Lot #</TableHead>
                    <TableHead className="text-xs">Expiry Date</TableHead>
                    <TableHead className="text-xs text-right">
                      Remaining / Initial
                    </TableHead>
                    <TableHead className="text-xs text-right">
                      Unit Cost
                    </TableHead>
                    <TableHead className="text-xs text-right">
                      Write-Off / Adjust
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredBatches.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell>
                        <div className="font-semibold text-sm text-slate-900">
                          {b.brandName}{" "}
                          <span className="font-normal text-xs text-slate-500">
                            {b.dosage}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {b.supplierName ?? "Supplier N/A"}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs font-medium">
                        {b.batchNumber}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs">{b.expiryDate}</span>
                          {b.expiryBucket === "EXPIRED" ? (
                            <Badge
                              variant="outline"
                              className="border-red-200 bg-red-50 text-red-700 text-[10px]"
                            >
                              EXPIRED
                            </Badge>
                          ) : b.expiryBucket === "VALID" ? (
                            <Badge
                              variant="outline"
                              className="border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px]"
                            >
                              {b.daysRemaining}d
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="border-amber-200 bg-amber-50 text-amber-800 text-[10px]"
                            >
                              &le; {b.expiryBucket} ({b.daysRemaining}d)
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        <strong>{b.quantityRemaining}</strong> /{" "}
                        {b.quantityInitial} {b.baseUnit}s
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {formatPeso(b.supplierCost)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={b.quantityRemaining === 0}
                          onClick={() => {
                            setAdjustTarget(b);
                            setAdjustForm({
                              adjustmentType:
                                b.expiryBucket === "EXPIRED"
                                  ? "EXPIRED"
                                  : "DAMAGED",
                              quantityDelta: String(
                                b.expiryBucket === "EXPIRED"
                                  ? -b.quantityRemaining
                                  : -1
                              ),
                              notes:
                                b.expiryBucket === "EXPIRED"
                                  ? "Pulled expired batch from shelf"
                                  : "",
                            });
                          }}
                          className="h-8 px-2.5 text-xs font-medium bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
                        >
                          <AlertTriangle className="h-3.5 w-3.5 mr-1 text-amber-600" />
                          Adjust
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="adjustments" className="mt-3">
          <Card className="border-slate-200 bg-white shadow-xs">
            <CardHeader className="py-3 px-4 border-b border-slate-200">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-slate-600" />
                Recent Stock Deliveries &amp; Adjustments
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50">
                    <TableHead className="text-xs">Timestamp</TableHead>
                    <TableHead className="text-xs">Type</TableHead>
                    <TableHead className="text-xs">Medicine / Batch</TableHead>
                    <TableHead className="text-xs text-right">Delta</TableHead>
                    <TableHead className="text-xs">Notes</TableHead>
                    <TableHead className="text-xs">By</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {adjustmentsList.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="text-xs text-slate-600 whitespace-nowrap">
                        {formatManilaDateTime(a.createdAt)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            a.adjustmentType === "STOCK_IN" ||
                            a.adjustmentType === "RETURN_RESTOCK"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : a.adjustmentType === "EXPIRED" ||
                                  a.adjustmentType === "DAMAGED" ||
                                  a.adjustmentType === "RETURN_QUARANTINE"
                                ? "border-red-200 bg-red-50 text-red-700"
                                : "border-amber-200 bg-amber-50 text-amber-800"
                          }`}
                        >
                          {a.adjustmentType}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="font-semibold text-slate-900">
                          {a.brandName}
                        </span>{" "}
                        <span className="font-mono text-slate-500">
                          ({a.batchNumber})
                        </span>
                      </TableCell>
                      <TableCell
                        className={`text-right font-mono text-xs font-semibold tabular-nums ${
                          a.quantityDelta > 0
                            ? "text-emerald-700"
                            : a.quantityDelta < 0
                              ? "text-red-700"
                              : "text-slate-500"
                        }`}
                      >
                        {a.quantityDelta > 0
                          ? `+${a.quantityDelta}`
                          : a.quantityDelta}
                      </TableCell>
                      <TableCell className="text-xs text-slate-700">
                        {a.notes ?? "—"}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {a.userName}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Add Medicine Modal */}
      <Dialog open={addProdOpen} onOpenChange={setAddProdOpen}>
        <DialogContent className="sm:max-w-lg bg-white border-slate-200">
          <DialogHeader>
            <DialogTitle>Add New Medicine / Product</DialogTitle>
            <DialogDescription className="text-xs">
              Configure base unit pricing, SC/PWD VAT-exemption eligibility, and
              initial barcode.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateProduct} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Brand Name *</Label>
                <Input
                  value={newProd.brandName}
                  onChange={(e) =>
                    setNewProd({ ...newProd, brandName: e.target.value })
                  }
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Generic Name *</Label>
                <Input
                  value={newProd.genericName}
                  onChange={(e) =>
                    setNewProd({ ...newProd, genericName: e.target.value })
                  }
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Dosage *</Label>
                <Input
                  value={newProd.dosage}
                  onChange={(e) =>
                    setNewProd({ ...newProd, dosage: e.target.value })
                  }
                  placeholder="e.g. 500mg"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Form *</Label>
                <Input
                  value={newProd.form}
                  onChange={(e) =>
                    setNewProd({ ...newProd, form: e.target.value })
                  }
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Category *</Label>
                <Input
                  value={newProd.category}
                  onChange={(e) =>
                    setNewProd({ ...newProd, category: e.target.value })
                  }
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Base Unit *</Label>
                <Input
                  value={newProd.baseUnit}
                  onChange={(e) =>
                    setNewProd({ ...newProd, baseUnit: e.target.value })
                  }
                  placeholder="tablet, capsule, bottle"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Selling Price / Base Unit (₱) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={newProd.sellingPrice}
                  onChange={(e) =>
                    setNewProd({ ...newProd, sellingPrice: e.target.value })
                  }
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Cost Price / Base Unit (₱) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={newProd.costPrice}
                  onChange={(e) =>
                    setNewProd({ ...newProd, costPrice: e.target.value })
                  }
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="space-y-1">
                <Label>Reorder Level</Label>
                <Input
                  type="number"
                  value={newProd.reorderLevel}
                  onChange={(e) =>
                    setNewProd({ ...newProd, reorderLevel: e.target.value })
                  }
                />
              </div>
              <label className="flex items-center gap-2 pt-5">
                <input
                  type="checkbox"
                  checked={newProd.isVatExemptEligible}
                  onChange={(e) =>
                    setNewProd({
                      ...newProd,
                      isVatExemptEligible: e.target.checked,
                    })
                  }
                />
                <span>SC/PWD Eligible</span>
              </label>
              <label className="flex items-center gap-2 pt-5">
                <input
                  type="checkbox"
                  checked={newProd.isColdChain}
                  onChange={(e) =>
                    setNewProd({ ...newProd, isColdChain: e.target.checked })
                  }
                />
                <span>Cold-Chain</span>
              </label>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 space-y-2">
              <div className="font-semibold text-slate-700">
                Initial Barcode (Optional)
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Input
                  value={newProd.barcode}
                  onChange={(e) =>
                    setNewProd({ ...newProd, barcode: e.target.value })
                  }
                  placeholder="Barcode #"
                  className="font-mono bg-white"
                />
                <Input
                  value={newProd.barcodeLabel}
                  onChange={(e) =>
                    setNewProd({ ...newProd, barcodeLabel: e.target.value })
                  }
                  placeholder="Unit Label"
                  className="bg-white"
                />
                <Input
                  type="number"
                  min="1"
                  value={newProd.unitMultiplier}
                  onChange={(e) =>
                    setNewProd({ ...newProd, unitMultiplier: e.target.value })
                  }
                  placeholder="Multiplier"
                  className="font-mono bg-white"
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddProdOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-[#059669] hover:bg-[#047857] text-white"
              >
                Save Medicine
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Manage Barcodes Modal */}
      <Dialog
        open={Boolean(barcodeTarget)}
        onOpenChange={(o) => !o && setBarcodeTarget(null)}
      >
        <DialogContent className="sm:max-w-md bg-white border-slate-200">
          <DialogHeader>
            <DialogTitle>
              Barcodes — {barcodeTarget?.brandName} ({barcodeTarget?.dosage})
            </DialogTitle>
            <DialogDescription className="text-xs">
              Map piece (×1), blister (×10), or box (×100) barcodes to deduct
              base units automatically on scan.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="divide-y divide-slate-200 rounded border border-slate-200">
              {barcodeTarget?.barcodes.map((b) => (
                <div
                  key={b.id}
                  className="p-2 flex items-center justify-between"
                >
                  <div>
                    <div className="font-mono font-semibold text-slate-900">
                      {b.barcode}
                    </div>
                    <div className="text-slate-500">
                      {b.label} · Deducts ×{b.unitMultiplier}{" "}
                      {barcodeTarget.baseUnit}(s)
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() =>
                      void handleDeleteBarcode(barcodeTarget.id, b.id)
                    }
                    className="h-7 w-7 text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddBarcode} className="space-y-2 pt-2">
              <div className="font-semibold text-slate-700">
                Add Unit Barcode
              </div>
              <Input
                value={newBarcode.barcode}
                onChange={(e) =>
                  setNewBarcode({ ...newBarcode, barcode: e.target.value })
                }
                placeholder="Scan or type barcode"
                className="font-mono"
                required
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={newBarcode.label}
                  onChange={(e) =>
                    setNewBarcode({ ...newBarcode, label: e.target.value })
                  }
                  placeholder="e.g. Box (100 Tablets)"
                  required
                />
                <Input
                  type="number"
                  min="1"
                  value={newBarcode.unitMultiplier}
                  onChange={(e) =>
                    setNewBarcode({
                      ...newBarcode,
                      unitMultiplier: e.target.value,
                    })
                  }
                  placeholder="Base unit multiplier"
                  required
                />
              </div>
              <Button
                type="submit"
                className="w-full bg-[#059669] hover:bg-[#047857] text-white"
              >
                Assign Barcode
              </Button>
            </form>
          </div>
        </DialogContent>
      </Dialog>

      {/* Stock-In Delivery Modal */}
      <Dialog open={stockInOpen} onOpenChange={setStockInOpen}>
        <DialogContent className="sm:max-w-md bg-white border-slate-200">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PackagePlus className="h-5 w-5 text-[#059669]" />
              Receive Stock-In Delivery
            </DialogTitle>
            <DialogDescription className="text-xs">
              Log supplier delivery by Batch/Lot Number and Expiration Date.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleStockInSubmit} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>Medicine *</Label>
              <select
                value={stockIn.productId}
                onChange={(e) =>
                  setStockIn({ ...stockIn, productId: e.target.value })
                }
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                required
              >
                <option value="">Select medicine...</option>
                {productsList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.brandName} ({p.genericName} {p.dosage})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Batch / Lot # *</Label>
                <Input
                  value={stockIn.batchNumber}
                  onChange={(e) =>
                    setStockIn({ ...stockIn, batchNumber: e.target.value })
                  }
                  placeholder="e.g. LOT-2026-12"
                  className="font-mono"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Expiration Date *</Label>
                <Input
                  type="date"
                  value={stockIn.expiryDate}
                  onChange={(e) =>
                    setStockIn({ ...stockIn, expiryDate: e.target.value })
                  }
                  required
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Supplier Name</Label>
              <Input
                value={stockIn.supplierName}
                onChange={(e) =>
                  setStockIn({ ...stockIn, supplierName: e.target.value })
                }
                placeholder="e.g. Unilab Direct / Zuellig"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Delivered Packs / Units *</Label>
                <Input
                  type="number"
                  min="1"
                  value={stockIn.quantityInput}
                  onChange={(e) =>
                    setStockIn({ ...stockIn, quantityInput: e.target.value })
                  }
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Base Units per Pack *</Label>
                <Input
                  type="number"
                  min="1"
                  value={stockIn.unitMultiplier}
                  onChange={(e) =>
                    setStockIn({ ...stockIn, unitMultiplier: e.target.value })
                  }
                  required
                />
              </div>
            </div>
            <div className="rounded-md bg-slate-50 border border-slate-200 px-3 py-2 font-mono text-slate-700">
              Total Base Units Added:{" "}
              <strong>
                {(Number(stockIn.quantityInput) || 0) *
                  (Number(stockIn.unitMultiplier) || 1)}{" "}
                {selectedStockInProduct?.baseUnit ?? "units"}
              </strong>
            </div>
            <div className="space-y-1">
              <Label>Supplier Cost (₱) *</Label>
              <Input
                type="number"
                step="0.01"
                value={stockIn.costInput}
                onChange={(e) =>
                  setStockIn({ ...stockIn, costInput: e.target.value })
                }
                required
              />
              <label className="flex items-center gap-2 pt-1 text-slate-600">
                <input
                  type="checkbox"
                  checked={stockIn.costIsPerPack}
                  onChange={(e) =>
                    setStockIn({ ...stockIn, costIsPerPack: e.target.checked })
                  }
                />
                <span>
                  Cost entered is per pack (auto-divides by multiplier for base
                  unit COGS)
                </span>
              </label>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStockInOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-[#059669] hover:bg-[#047857] text-white"
              >
                Save Stock-In
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Manual Adjustment / Write-Off Modal */}
      <Dialog
        open={Boolean(adjustTarget)}
        onOpenChange={(o) => !o && setAdjustTarget(null)}
      >
        <DialogContent className="sm:max-w-md bg-white border-slate-200">
          <DialogHeader>
            <DialogTitle>
              Adjust Batch — {adjustTarget?.brandName} ({adjustTarget?.batchNumber})
            </DialogTitle>
            <DialogDescription className="text-xs">
              Remaining: {adjustTarget?.quantityRemaining}{" "}
              {adjustTarget?.baseUnit}(s). Mandatory reason dropdown required for
              audit trail.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAdjustmentSubmit} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>Adjustment Reason *</Label>
              <select
                value={adjustForm.adjustmentType}
                onChange={(e) =>
                  setAdjustForm({
                    ...adjustForm,
                    adjustmentType: e.target.value as
                      | "DAMAGED"
                      | "EXPIRED"
                      | "COUNT_CORRECTION",
                  })
                }
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
              >
                <option value="DAMAGED">Damaged</option>
                <option value="EXPIRED">Expired</option>
                <option value="COUNT_CORRECTION">Count Correction</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label>Quantity Delta (negative to write off) *</Label>
              <Input
                type="number"
                value={adjustForm.quantityDelta}
                onChange={(e) =>
                  setAdjustForm({
                    ...adjustForm,
                    quantityDelta: e.target.value,
                  })
                }
                className="font-mono"
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Notes / Explanation *</Label>
              <Input
                value={adjustForm.notes}
                onChange={(e) =>
                  setAdjustForm({ ...adjustForm, notes: e.target.value })
                }
                placeholder="Describe damage, expiry pullout, or recount finding"
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAdjustTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-[#D97706] hover:bg-amber-700 text-white"
              >
                Confirm Adjustment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Medicine Confirmation Modal */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && !deleting && setDeleteTarget(null)}
      >
        <DialogContent className="sm:max-w-md bg-white border-slate-200">
          <DialogHeader>
            <DialogTitle className="text-red-700 flex items-center gap-2">
              <Trash2 className="h-5 w-5" />
              Delete {deleteTarget?.brandName} ({deleteTarget?.dosage})?
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 space-y-1.5 pt-1">
              <span className="block">
                This removes <strong>{deleteTarget?.brandName}</strong> from
                the POS Counter and Inventory &amp; FEFO Batch Management.
              </span>
              <span className="block">
                If this medicine has no past sales, it and its batches are
                permanently deleted. If it appears on past BIR receipts, it will
                be archived so historical sales records remain intact.
              </span>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={deleting}
              onClick={() => void handleDeleteProduct()}
              className="bg-[#DC2626] hover:bg-red-700 text-white"
            >
              {deleting ? "Deleting..." : "Confirm Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
