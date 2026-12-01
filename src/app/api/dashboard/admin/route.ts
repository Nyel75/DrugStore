import { NextResponse } from "next/server";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLogs, returns, transactions, users } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { round2 } from "@/lib/pricing";
import {
  getManilaDateOffset,
  getManilaDateString,
  getManilaDayRange,
} from "@/lib/time";

export async function GET(request: Request) {
  try {
    await requireAuth(["ADMIN"]);
    const { searchParams } = new URL(request.url);
    const period = (searchParams.get("period") ?? "daily") as
      | "daily"
      | "weekly"
      | "monthly";

    const todayYmd = getManilaDateString();
    const lookbackDays =
      period === "monthly" ? 29 : period === "weekly" ? 6 : 0;
    const fromYmd = getManilaDateOffset(-lookbackDays);
    const { start } = getManilaDayRange(fromYmd);
    const { end } = getManilaDayRange(todayYmd);

    const db = getDb();
    const [txnRows, returnRows, recentAudits] = await Promise.all([
      db
        .select()
        .from(transactions)
        .where(
          and(
            gte(transactions.createdAt, start),
            lte(transactions.createdAt, end)
          )
        )
        .orderBy(desc(transactions.createdAt)),
      db
        .select()
        .from(returns)
        .where(
          and(gte(returns.createdAt, start), lte(returns.createdAt, end))
        ),
      db
        .select({
          id: auditLogs.id,
          action: auditLogs.action,
          summary: auditLogs.summary,
          createdAt: auditLogs.createdAt,
          actorName: users.fullName,
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorUserId, users.id))
        .orderBy(desc(auditLogs.createdAt))
        .limit(12),
    ]);

    let grossSales = 0;
    let netSales = 0;
    let totalCost = 0;
    let totalDiscounts = 0;
    let scPwdSalesCount = 0;
    let voidedCount = 0;

    let cashSales = 0;
    let gcashSales = 0;
    let mayaSales = 0;
    let bankSales = 0;

    // Build daily series map
    const dayBucket = new Map<
      string,
      { date: string; grossSales: number; netProfit: number; txns: number }
    >();
    const seriesDays = period === "daily" ? 7 : lookbackDays + 1;
    const chartFromYmd = getManilaDateOffset(-(seriesDays - 1));
    for (let i = 0; i < seriesDays; i++) {
      const d = getManilaDateOffset(-(seriesDays - 1 - i));
      dayBucket.set(d, { date: d.slice(5), grossSales: 0, netProfit: 0, txns: 0 });
    }

    const { start: chartStart } = getManilaDayRange(chartFromYmd);
    const chartTxns =
      period === "daily"
        ? await db
            .select()
            .from(transactions)
            .where(
              and(
                gte(transactions.createdAt, chartStart),
                lte(transactions.createdAt, end)
              )
            )
        : txnRows;

    for (const t of chartTxns) {
      if (t.status === "VOIDED") continue;
      const ymd = getManilaDateString(new Date(t.createdAt));
      const b = dayBucket.get(ymd);
      if (b) {
        const net = Number(t.netAmount);
        const cost = Number(t.totalCost);
        b.grossSales = round2(b.grossSales + net);
        b.netProfit = round2(b.netProfit + (net - cost));
        b.txns += 1;
      }
    }

    for (const t of txnRows) {
      if (t.status === "VOIDED") {
        voidedCount += 1;
        continue;
      }
      const gross = Number(t.grossAmount);
      const net = Number(t.netAmount);
      const cost = Number(t.totalCost);

      grossSales = round2(grossSales + gross);
      netSales = round2(netSales + net);
      totalCost = round2(totalCost + cost);
      totalDiscounts = round2(totalDiscounts + Number(t.discountAmount));
      if (t.isScPwd) scPwdSalesCount += 1;

      if (t.paymentMethod === "CASH") cashSales = round2(cashSales + net);
      else if (t.paymentMethod === "GCASH") gcashSales = round2(gcashSales + net);
      else if (t.paymentMethod === "MAYA") mayaSales = round2(mayaSales + net);
      else bankSales = round2(bankSales + net);
    }

    let cashRefundOutflow = 0;
    let exchangeCashInflow = 0;
    let totalRefundsValue = 0;

    for (const r of returnRows) {
      totalRefundsValue = round2(totalRefundsValue + Number(r.returnedAmount));
      const adj = Number(r.amountAdjusted);
      if (r.paymentMethod === "CASH") {
        if (adj < 0) cashRefundOutflow = round2(cashRefundOutflow + Math.abs(adj));
        else if (adj > 0) exchangeCashInflow = round2(exchangeCashInflow + adj);
      }
    }

    const netProfit = round2(netSales - totalCost - totalRefundsValue);
    const profitMarginPct =
      netSales > 0 ? round2((netProfit / netSales) * 100) : 0;
    const expectedCashInDrawer = round2(
      cashSales + exchangeCashInflow - cashRefundOutflow
    );

    return NextResponse.json({
      period,
      fromYmd,
      toYmd: todayYmd,
      kpis: {
        grossSales,
        netSales,
        totalCost,
        netProfit,
        profitMarginPct,
        totalDiscounts,
        totalRefundsValue,
        scPwdSalesCount,
        completedCount: txnRows.length - voidedCount,
        voidedCount,
      },
      reconciliation: {
        cashSales,
        cashRefundOutflow,
        exchangeCashInflow,
        expectedCashInDrawer,
        gcashSales,
        mayaSales,
        bankSales,
        totalReconciled: round2(
          expectedCashInDrawer + gcashSales + mayaSales + bankSales
        ),
      },
      chartSeries: Array.from(dayBucket.values()),
      recentAudits,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/dashboard/admin");
  }
}
