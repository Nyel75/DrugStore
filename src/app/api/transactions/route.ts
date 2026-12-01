import { NextResponse } from "next/server";
import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb } from "@/db";
import {
  inventoryBatches,
  products,
  transactionItems,
  transactions,
  users,
} from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getManilaDayRange } from "@/lib/time";

export async function GET(request: Request) {
  try {
    await requireAuth();
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") ?? "").trim().toLowerCase();
    const dateParam = searchParams.get("date"); // YYYY-MM-DD optional
    const statusParam = searchParams.get("status");

    const db = getDb();
    const conditions = [];
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      const { start, end } = getManilaDayRange(dateParam);
      conditions.push(gte(transactions.createdAt, start));
      conditions.push(lte(transactions.createdAt, end));
    }
    if (
      statusParam &&
      ["COMPLETED", "VOIDED", "PARTIALLY_RETURNED", "RETURNED"].includes(
        statusParam
      )
    ) {
      conditions.push(
        eq(
          transactions.status,
          statusParam as
            | "COMPLETED"
            | "VOIDED"
            | "PARTIALLY_RETURNED"
            | "RETURNED"
        )
      );
    }

    const txnRows = await db
      .select({
        id: transactions.id,
        refCode: transactions.refCode,
        status: transactions.status,
        grossAmount: transactions.grossAmount,
        lessVatAmount: transactions.lessVatAmount,
        discountAmount: transactions.discountAmount,
        netAmount: transactions.netAmount,
        paymentMethod: transactions.paymentMethod,
        paymentReference: transactions.paymentReference,
        isScPwd: transactions.isScPwd,
        scPwdName: transactions.scPwdName,
        scPwdId: transactions.scPwdId,
        createdAt: transactions.createdAt,
        cashierName: users.fullName,
      })
      .from(transactions)
      .innerJoin(users, eq(transactions.cashierId, users.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(transactions.createdAt))
      .limit(100);

    const txnIds = txnRows.map((t) => t.id);
    const itemRows =
      txnIds.length > 0
        ? await db
            .select({
              id: transactionItems.id,
              transactionId: transactionItems.transactionId,
              productId: transactionItems.productId,
              batchId: transactionItems.batchId,
              unitLabel: transactionItems.unitLabel,
              qtyDeducted: transactionItems.qtyDeducted,
              qtyReturned: transactionItems.qtyReturned,
              unitPrice: transactionItems.unitPrice,
              subtotal: transactionItems.subtotal,
              brandName: products.brandName,
              genericName: products.genericName,
              dosage: products.dosage,
              baseUnit: products.baseUnit,
              isColdChain: products.isColdChain,
              batchNumber: inventoryBatches.batchNumber,
              expiryDate: inventoryBatches.expiryDate,
            })
            .from(transactionItems)
            .innerJoin(products, eq(transactionItems.productId, products.id))
            .innerJoin(
              inventoryBatches,
              eq(transactionItems.batchId, inventoryBatches.id)
            )
            .where(inArray(transactionItems.transactionId, txnIds))
        : [];

    const itemsByTxn = new Map<string, typeof itemRows>();
    for (const item of itemRows) {
      const list = itemsByTxn.get(item.transactionId) ?? [];
      list.push(item);
      itemsByTxn.set(item.transactionId, list);
    }

    const filtered = txnRows
      .map((t) => {
        const items = (itemsByTxn.get(t.id) ?? []).map((it) => ({
          ...it,
          unitPrice: Number(it.unitPrice),
          subtotal: Number(it.subtotal),
          returnableQty: Math.max(0, it.qtyDeducted - it.qtyReturned),
        }));
        return {
          ...t,
          grossAmount: Number(t.grossAmount),
          lessVatAmount: Number(t.lessVatAmount),
          discountAmount: Number(t.discountAmount),
          netAmount: Number(t.netAmount),
          items,
        };
      })
      .filter((t) => {
        if (!q) return true;
        const itemHit = t.items.some(
          (it) =>
            it.brandName.toLowerCase().includes(q) ||
            it.genericName.toLowerCase().includes(q)
        );
        return (
          itemHit ||
          t.refCode.toLowerCase().includes(q) ||
          (t.scPwdName ?? "").toLowerCase().includes(q) ||
          (t.paymentReference ?? "").toLowerCase().includes(q)
        );
      });

    return NextResponse.json({ transactions: filtered });
  } catch (error) {
    return handleApiError(error, "GET /api/transactions");
  }
}
