"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowUpRight,
  Banknote,
  ClipboardList,
  TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatPeso } from "@/lib/format";
import { formatManilaDateTime } from "@/lib/time";

interface AdminDashboardData {
  period: "daily" | "weekly" | "monthly";
  fromYmd: string;
  toYmd: string;
  kpis: {
    grossSales: number;
    netSales: number;
    totalCost: number;
    netProfit: number;
    profitMarginPct: number;
    totalDiscounts: number;
    totalRefundsValue: number;
    scPwdSalesCount: number;
    completedCount: number;
    voidedCount: number;
  };
  reconciliation: {
    cashSales: number;
    cashRefundOutflow: number;
    exchangeCashInflow: number;
    expectedCashInDrawer: number;
    gcashSales: number;
    mayaSales: number;
    bankSales: number;
    totalReconciled: number;
  };
  chartSeries: Array<{
    date: string;
    grossSales: number;
    netProfit: number;
    txns: number;
  }>;
  recentAudits: Array<{
    id: string;
    action: string;
    summary: string;
    createdAt: string;
    actorName: string | null;
  }>;
}

export function AdminDashboard() {
  const [period, setPeriod] = useState<"daily" | "weekly" | "monthly">("weekly");
  const [data, setData] = useState<AdminDashboardData | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch(`/api/dashboard/admin?period=${period}`);
      if (res.ok && !cancelled) {
        setData(await res.json());
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [period]);

  if (!data) {
    return (
      <div className="p-8 text-center text-xs text-slate-500">
        Loading owner financial dashboard...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Owner Sales, Profit &amp; Drawer Reconciliation
          </h1>
          <p className="text-xs text-slate-600">
            Window: {data.fromYmd} to {data.toYmd} (Asia/Manila)
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {(["daily", "weekly", "monthly"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-3 py-1.5 rounded-md border text-xs font-semibold capitalize ${
                period === p
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="border-slate-200 bg-white shadow-xs">
          <CardContent className="p-3.5">
            <div className="text-xs text-slate-500 font-medium">
              Net Sales (After SC/PWD)
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatPeso(data.kpis.netSales)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Gross: {formatPeso(data.kpis.grossSales)} · {data.kpis.completedCount} sales
            </div>
          </CardContent>
        </Card>

        <Card className="border-emerald-200 bg-white shadow-xs">
          <CardContent className="p-3.5">
            <div className="flex items-center justify-between text-xs text-emerald-700 font-medium">
              <span>Net Profit</span>
              <TrendingUp className="h-4 w-4" />
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {formatPeso(data.kpis.netProfit)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Margin: <strong>{data.kpis.profitMarginPct}%</strong> · COGS{" "}
              {formatPeso(data.kpis.totalCost)}
            </div>
          </CardContent>
        </Card>

        <Card className="border-amber-200 bg-white shadow-xs">
          <CardContent className="p-3.5">
            <div className="text-xs text-amber-800 font-medium">
              SC/PWD Discounts Granted
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
              {formatPeso(data.kpis.totalDiscounts)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Across {data.kpis.scPwdSalesCount} compliant transaction(s)
            </div>
          </CardContent>
        </Card>

        <Card className="border-red-200 bg-white shadow-xs">
          <CardContent className="p-3.5">
            <div className="text-xs text-red-700 font-medium">
              Returns &amp; Voids
            </div>
            <div className="text-2xl font-bold font-mono tabular-nums text-red-700 mt-1">
              {formatPeso(data.kpis.totalRefundsValue)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Voided transactions: {data.kpis.voidedCount}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Chart + End-of-Day Reconciliation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-7 border-slate-200 bg-white shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">
              Sales vs. Net Profit Trend
            </CardTitle>
          </CardHeader>
          <CardContent className="h-72 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.chartSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#475569" }} />
                <YAxis tick={{ fontSize: 11, fill: "#475569" }} />
                <Tooltip
                  formatter={(val: unknown) => formatPeso(Number(val))}
                  contentStyle={{
                    backgroundColor: "#FFFFFF",
                    borderColor: "#E2E8F0",
                    fontSize: "12px",
                  }}
                />
                <Bar
                  dataKey="grossSales"
                  name="Net Sales"
                  fill="#0F172A"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="netProfit"
                  name="Net Profit"
                  fill="#059669"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5 border-slate-200 bg-white shadow-xs">
          <CardHeader className="pb-2 border-b border-slate-200">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Banknote className="h-4 w-4 text-[#059669]" />
              Payment Reconciliation
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-3 text-xs">
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3">
              <div className="text-emerald-800 font-medium">
                Expected Cash in Drawer
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-900 mt-0.5">
                {formatPeso(data.reconciliation.expectedCashInDrawer)}
              </div>
              <div className="text-[11px] text-emerald-800 mt-1 space-y-0.5 font-mono">
                <div className="flex justify-between">
                  <span>Cash Sales:</span>
                  <span>+{formatPeso(data.reconciliation.cashSales)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Exchange Cash Collected:</span>
                  <span>
                    +{formatPeso(data.reconciliation.exchangeCashInflow)}
                  </span>
                </div>
                <div className="flex justify-between text-red-700">
                  <span>Cash Refunds Paid Out:</span>
                  <span>
                    -{formatPeso(data.reconciliation.cashRefundOutflow)}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">GCash Total</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatPeso(data.reconciliation.gcashSales)}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">Maya Total</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatPeso(data.reconciliation.mayaSales)}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">Bank Transfer Total</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatPeso(data.reconciliation.bankSales)}
                </span>
              </div>
              <div className="flex justify-between pt-1 text-sm font-bold text-slate-900">
                <span>Total Reconciled Funds</span>
                <span className="font-mono tabular-nums">
                  {formatPeso(data.reconciliation.totalReconciled)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Audit Activity */}
      <Card className="border-slate-200 bg-white shadow-xs">
        <CardHeader className="py-3 px-4 border-b border-slate-200 flex flex-row items-center justify-between">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-slate-600" />
            Recent Sensitive Actions &amp; Audit Trail
          </CardTitle>
          <Link
            href="/audit"
            className={cn(
              buttonVariants({ variant: "outline", size: "sm" }),
              "h-7 text-xs"
            )}
          >
            Full Audit Log
            <ArrowUpRight className="h-3.5 w-3.5 ml-1" />
          </Link>
        </CardHeader>
        <CardContent className="p-0 divide-y divide-slate-100">
          {data.recentAudits.map((a) => (
            <div
              key={a.id}
              className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Badge
                  variant="outline"
                  className="text-[10px] font-mono shrink-0 border-slate-300 bg-slate-50"
                >
                  {a.action}
                </Badge>
                <span className="text-slate-800 truncate">{a.summary}</span>
              </div>
              <div className="text-slate-500 shrink-0 text-[11px]">
                {a.actorName ?? "System"} · {formatManilaDateTime(a.createdAt)}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
