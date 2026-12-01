"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  Clock,
  PackageX,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface PharmacistData {
  todayYmd: string;
  counts: {
    outOfStock: number;
    lowStock: number;
    expiredBatches: number;
    expiring30: number;
    expiring60: number;
    expiring90: number;
  };
  expiringBatches: Array<{
    id: string;
    brandName: string;
    genericName: string;
    dosage: string;
    baseUnit: string;
    batchNumber: string;
    expiryDate: string;
    quantityRemaining: number;
    daysRemaining: number;
    bucket: "EXPIRED" | "30D" | "60D" | "90D";
  }>;
  outOfStock: Array<{
    id: string;
    brandName: string;
    genericName: string;
    dosage: string;
    baseUnit: string;
    sellableQty: number;
    reorderLevel: number;
  }>;
  lowStock: Array<{
    id: string;
    brandName: string;
    genericName: string;
    dosage: string;
    baseUnit: string;
    sellableQty: number;
    reorderLevel: number;
  }>;
  fastMoving: Array<{
    id: string;
    brandName: string;
    genericName: string;
    dosage: string;
    baseUnit: string;
    unitsSold30d: number;
    sellableQty: number;
  }>;
  slowMoving: Array<{
    id: string;
    brandName: string;
    genericName: string;
    dosage: string;
    baseUnit: string;
    unitsSold30d: number;
    sellableQty: number;
  }>;
}

export function PharmacistDashboard() {
  const [data, setData] = useState<PharmacistData | null>(null);
  const [bucketFilter, setBucketFilter] = useState<
    "ALL" | "EXPIRED" | "30D" | "60D" | "90D"
  >("ALL");
  const [writingOffId, setWritingOffId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    const res = await fetch("/api/dashboard/pharmacist");
    if (res.ok) {
      setData(await res.json());
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/dashboard/pharmacist");
      if (res.ok && !cancelled) {
        setData(await res.json());
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function writeOffExpired(batchId: string, qty: number) {
    setWritingOffId(batchId);
    try {
      const res = await fetch("/api/inventory/adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId,
          adjustmentType: "EXPIRED",
          quantityDelta: -qty,
          notes: "Pharmacist shelf pullout of expired batch",
        }),
      });
      if (res.ok) {
        await loadDashboard();
      }
    } finally {
      setWritingOffId(null);
    }
  }

  if (!data) {
    return (
      <div className="p-8 text-center text-xs text-slate-500">
        Loading pharmacist alerts...
      </div>
    );
  }

  const filteredBatches = data.expiringBatches.filter((b) =>
    bucketFilter === "ALL" ? true : b.bucket === bucketFilter
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Pharmacist Compliance &amp; Stock Alerts
          </h1>
          <p className="text-xs text-slate-600">
            Actionable expiry pullouts (90 / 60 / 30 days), low-stock
            replenishment, and 30-day dispensing velocity ({data.todayYmd}).
          </p>
        </div>
        <Link
          href="/inventory"
          className={cn(
            buttonVariants({ size: "sm" }),
            "bg-[#059669] hover:bg-[#047857] text-white text-xs"
          )}
        >
          Open Inventory &amp; Stock-In
          <ArrowUpRight className="h-3.5 w-3.5 ml-1" />
        </Link>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="border-red-200 bg-white shadow-xs">
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between text-xs text-red-700 font-medium">
              <span>Out of Stock</span>
              <PackageX className="h-4 w-4" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-red-700 mt-1">
              {data.counts.outOfStock}
            </div>
            <div className="text-[11px] text-slate-500">
              Medicines with 0 sellable units
            </div>
          </CardContent>
        </Card>

        <Card className="border-red-200 bg-white shadow-xs">
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between text-xs text-red-700 font-medium">
              <span>Expired Batches</span>
              <AlertCircle className="h-4 w-4" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-red-700 mt-1">
              {data.counts.expiredBatches}
            </div>
            <div className="text-[11px] text-slate-500">
              Blocked from POS; pull from shelf
            </div>
          </CardContent>
        </Card>

        <Card className="border-amber-200 bg-white shadow-xs">
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between text-xs text-amber-800 font-medium">
              <span>Low-Stock Items</span>
              <TrendingDown className="h-4 w-4" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
              {data.counts.lowStock}
            </div>
            <div className="text-[11px] text-slate-500">
              At or below reorder threshold
            </div>
          </CardContent>
        </Card>

        <Card className="border-amber-200 bg-white shadow-xs">
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between text-xs text-amber-800 font-medium">
              <span>Expiring &le; 90 Days</span>
              <Clock className="h-4 w-4" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
              {data.counts.expiring30 +
                data.counts.expiring60 +
                data.counts.expiring90}
            </div>
            <div className="text-[11px] text-slate-500">
              30d: {data.counts.expiring30} · 60d: {data.counts.expiring60} ·
              90d: {data.counts.expiring90}
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="expiry">
        <TabsList className="bg-white border border-slate-200">
          <TabsTrigger value="expiry" className="text-xs">
            Expiring Soon &amp; Expired ({data.expiringBatches.length})
          </TabsTrigger>
          <TabsTrigger value="stock" className="text-xs">
            Out-of-Stock &amp; Low-Stock (
            {data.outOfStock.length + data.lowStock.length})
          </TabsTrigger>
          <TabsTrigger value="velocity" className="text-xs">
            Fast vs Slow Moving (30d)
          </TabsTrigger>
        </TabsList>

        <TabsContent value="expiry" className="mt-3 space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {(["ALL", "EXPIRED", "30D", "60D", "90D"] as const).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBucketFilter(b)}
                className={`px-3 py-1 rounded-md border text-xs font-medium ${
                  bucketFilter === b
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {b === "ALL"
                  ? "All Alerts"
                  : b === "EXPIRED"
                    ? "Expired"
                    : `Within ${b.replace("D", "")} Days`}
              </button>
            ))}
          </div>

          <Card className="border-slate-200 bg-white shadow-xs">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50">
                    <TableHead className="text-xs">Medicine</TableHead>
                    <TableHead className="text-xs">Batch / Lot #</TableHead>
                    <TableHead className="text-xs">Expiry Date</TableHead>
                    <TableHead className="text-xs text-right">
                      Units Left
                    </TableHead>
                    <TableHead className="text-xs text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredBatches.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="text-center py-8 text-xs text-slate-500"
                      >
                        No batches in this expiry window.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredBatches.map((b) => (
                      <TableRow key={b.id}>
                        <TableCell>
                          <div className="font-semibold text-sm text-slate-900">
                            {b.brandName} {b.dosage}
                          </div>
                          <div className="text-xs text-slate-500">
                            {b.genericName}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {b.batchNumber}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs">
                              {b.expiryDate}
                            </span>
                            {b.bucket === "EXPIRED" ? (
                              <Badge
                                variant="outline"
                                className="border-red-200 bg-red-50 text-red-700 text-[10px]"
                              >
                                EXPIRED ({Math.abs(b.daysRemaining)}d ago)
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="border-amber-200 bg-amber-50 text-amber-800 text-[10px]"
                              >
                                {b.daysRemaining} days left
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          {b.quantityRemaining} {b.baseUnit}(s)
                        </TableCell>
                        <TableCell className="text-right">
                          {b.bucket === "EXPIRED" ? (
                            <Button
                              type="button"
                              size="sm"
                              disabled={writingOffId === b.id}
                              onClick={() =>
                                void writeOffExpired(b.id, b.quantityRemaining)
                              }
                              className="h-7 text-xs bg-[#DC2626] hover:bg-red-700 text-white"
                            >
                              {writingOffId === b.id
                                ? "Writing Off..."
                                : "Write-Off Expired"}
                            </Button>
                          ) : (
                            <Badge
                              variant="outline"
                              className="border-amber-200 bg-amber-50 text-amber-800 text-[10px]"
                            >
                              FEFO Priority
                            </Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="stock" className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="border-red-200 bg-white shadow-xs">
            <CardHeader className="py-3 px-4 border-b border-slate-200">
              <CardTitle className="text-sm font-semibold text-red-700">
                Out-of-Stock Medicines ({data.outOfStock.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableBody>
                  {data.outOfStock.length === 0 ? (
                    <TableRow>
                      <TableCell className="text-xs text-slate-500 text-center py-6">
                        All medicines have sellable stock.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.outOfStock.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>
                          <div className="font-semibold text-xs text-slate-900">
                            {p.brandName} {p.dosage}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {p.genericName}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Badge
                            variant="outline"
                            className="border-red-200 bg-red-50 text-red-700 text-[10px]"
                          >
                            0 {p.baseUnit}s (Reorder &le; {p.reorderLevel})
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card className="border-amber-200 bg-white shadow-xs">
            <CardHeader className="py-3 px-4 border-b border-slate-200">
              <CardTitle className="text-sm font-semibold text-amber-800">
                Low-Stock Warnings ({data.lowStock.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableBody>
                  {data.lowStock.length === 0 ? (
                    <TableRow>
                      <TableCell className="text-xs text-slate-500 text-center py-6">
                        No items below reorder threshold.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.lowStock.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>
                          <div className="font-semibold text-xs text-slate-900">
                            {p.brandName} {p.dosage}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {p.genericName}
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs">
                          <Badge
                            variant="outline"
                            className="border-amber-200 bg-amber-50 text-amber-800 text-[10px]"
                          >
                            {p.sellableQty} / {p.reorderLevel} {p.baseUnit}s
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="velocity" className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="border-slate-200 bg-white shadow-xs">
            <CardHeader className="py-3 px-4 border-b border-slate-200">
              <CardTitle className="text-sm font-semibold flex items-center gap-2 text-emerald-800">
                <TrendingUp className="h-4 w-4" />
                Fast-Moving Medicines (30 Days)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableBody>
                  {data.fastMoving.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell>
                        <div className="font-semibold text-xs text-slate-900">
                          {m.brandName} {m.dosage}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {m.genericName}
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        <strong>{m.unitsSold30d}</strong> {m.baseUnit}s sold
                        <div className="text-[11px] text-slate-500">
                          {m.sellableQty} left
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white shadow-xs">
            <CardHeader className="py-3 px-4 border-b border-slate-200">
              <CardTitle className="text-sm font-semibold flex items-center gap-2 text-amber-800">
                <TrendingDown className="h-4 w-4" />
                Slow-Moving Medicines (30 Days)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableBody>
                  {data.slowMoving.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell>
                        <div className="font-semibold text-xs text-slate-900">
                          {m.brandName} {m.dosage}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {m.genericName}
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        <strong>{m.unitsSold30d}</strong> {m.baseUnit}s sold
                        <div className="text-[11px] text-slate-500">
                          {m.sellableQty} in stock
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
