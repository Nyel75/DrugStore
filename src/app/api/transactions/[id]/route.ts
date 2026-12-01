import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  inventoryBatches,
  products,
  returns,
  transactionItems,
  transactions,
  users,
} from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth();
    const { id } = await context.params;
    const db = getDb();

    const [txn] = await db
      .select({
        id: transactions.id,
        refCode: transactions.refCode,
        status: transactions.status,
        grossAmount: transactions.grossAmount,
        vatableSales: transactions.vatableSales,
        vatAmount: transactions.vatAmount,
        vatExemptSales: transactions.vatExemptSales,
        lessVatAmount: transactions.lessVatAmount,
        discountAmount: transactions.discountAmount,
        netAmount: transactions.netAmount,
        paymentMethod: transactions.paymentMethod,
        cashTendered: transactions.cashTendered,
        changeDue: transactions.changeDue,
        paymentReference: transactions.paymentReference,
        isScPwd: transactions.isScPwd,
        scPwdName: transactions.scPwdName,
        scPwdId: transactions.scPwdId,
        scPwdType: transactions.scPwdType,
        prescriptionNote: transactions.prescriptionNote,
        voidReason: transactions.voidReason,
        createdAt: transactions.createdAt,
        cashierName: users.fullName,
      })
      .from(transactions)
      .innerJoin(users, eq(transactions.cashierId, users.id))
      .where(eq(transactions.id, id))
      .limit(1);

    if (!txn) {
      return NextResponse.json(
        { error: "Transaction not found." },
        { status: 404 }
      );
    }

    const [items, returnHistory] = await Promise.all([
      db
        .select({
          id: transactionItems.id,
          productId: transactionItems.productId,
          batchId: transactionItems.batchId,
          unitLabel: transactionItems.unitLabel,
          qtyDeducted: transactionItems.qtyDeducted,
          qtyReturned: transactionItems.qtyReturned,
          unitPrice: transactionItems.unitPrice,
          lessVat: transactionItems.lessVat,
          discountAmount: transactionItems.discountAmount,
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
        .where(eq(transactionItems.transactionId, id)),
      db
        .select()
        .from(returns)
        .where(eq(returns.originalTransactionId, id)),
    ]);

    return NextResponse.json({
      transaction: {
        ...txn,
        grossAmount: Number(txn.grossAmount),
        vatableSales: Number(txn.vatableSales),
        vatAmount: Number(txn.vatAmount),
        vatExemptSales: Number(txn.vatExemptSales),
        lessVatAmount: Number(txn.lessVatAmount),
        discountAmount: Number(txn.discountAmount),
        netAmount: Number(txn.netAmount),
        cashTendered: txn.cashTendered ? Number(txn.cashTendered) : null,
        changeDue: txn.changeDue ? Number(txn.changeDue) : null,
        items: items.map((it) => ({
          ...it,
          unitPrice: Number(it.unitPrice),
          lessVat: Number(it.lessVat),
          discountAmount: Number(it.discountAmount),
          subtotal: Number(it.subtotal),
          returnableQty: Math.max(0, it.qtyDeducted - it.qtyReturned),
        })),
        returns: returnHistory,
      },
    });
  } catch (error) {
    return handleApiError(error, "GET /api/transactions/[id]");
  }
}
