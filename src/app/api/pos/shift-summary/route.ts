import { NextResponse } from "next/server";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { returns, transactions } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { round2 } from "@/lib/pricing";
import { getManilaDateString, getManilaDayRange } from "@/lib/time";

export async function GET() {
  try {
    const user = await requireAuth();
    const db = getDb();
    const todayYmd = getManilaDateString();
    const { start, end } = getManilaDayRange(todayYmd);

    const [myTxns, myReturns] = await Promise.all([
      db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.cashierId, user.id),
            gte(transactions.createdAt, start),
            lte(transactions.createdAt, end)
          )
        )
        .orderBy(desc(transactions.createdAt)),
      db
        .select()
        .from(returns)
        .where(
          and(
            eq(returns.processedByUserId, user.id),
            gte(returns.createdAt, start),
            lte(returns.createdAt, end)
          )
        )
        .orderBy(desc(returns.createdAt)),
    ]);

    let cashSales = 0;
    let gcashSales = 0;
    let mayaSales = 0;
    let bankSales = 0;
    let scPwdCount = 0;
    let completedCount = 0;
    let voidedCount = 0;

    for (const t of myTxns) {
      if (t.status === "VOIDED") {
        voidedCount += 1;
        continue;
      }
      completedCount += 1;
      if (t.isScPwd) scPwdCount += 1;
      const amt = Number(t.netAmount);
      if (t.paymentMethod === "CASH") cashSales = round2(cashSales + amt);
      else if (t.paymentMethod === "GCASH") gcashSales = round2(gcashSales + amt);
      else if (t.paymentMethod === "MAYA") mayaSales = round2(mayaSales + amt);
      else bankSales = round2(bankSales + amt);
    }

    let cashRefundOutflow = 0;
    let exchangeCashInflow = 0;
    for (const r of myReturns) {
      if (r.paymentMethod !== "CASH") continue;
      const adj = Number(r.amountAdjusted);
      if (adj < 0) cashRefundOutflow = round2(cashRefundOutflow + Math.abs(adj));
      else if (adj > 0) exchangeCashInflow = round2(exchangeCashInflow + adj);
    }

    const expectedCashInDrawer = round2(
      cashSales + exchangeCashInflow - cashRefundOutflow
    );

    return NextResponse.json({
      todayYmd,
      cashierName: user.fullName,
      summary: {
        completedCount,
        voidedCount,
        scPwdCount,
        cashSales,
        cashRefundOutflow,
        exchangeCashInflow,
        expectedCashInDrawer,
        gcashSales,
        mayaSales,
        bankSales,
        totalCollected: round2(
          expectedCashInDrawer + gcashSales + mayaSales + bankSales
        ),
      },
      recentTransactions: myTxns.slice(0, 20).map((t) => ({
        id: t.id,
        refCode: t.refCode,
        status: t.status,
        netAmount: Number(t.netAmount),
        paymentMethod: t.paymentMethod,
        paymentReference: t.paymentReference,
        isScPwd: t.isScPwd,
        createdAt: t.createdAt,
      })),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/pos/shift-summary");
  }
}
