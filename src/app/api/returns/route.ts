import { NextResponse } from "next/server";
import { z } from "zod";
import { desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import {
  auditLogs,
  inventoryBatches,
  products,
  returnItems,
  returns,
  stockAdjustments,
  transactionItems,
  transactions,
  users,
} from "@/db/schema";
import { requireAuth, verifyOverridePin } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import {
  allocateFefoBatches,
  computeLinePricing,
  round2,
} from "@/lib/pricing";
import { getManilaCompactDate, getManilaDateString } from "@/lib/time";

const createReturnSchema = z.object({
  originalTransactionId: z.string().uuid(),
  pharmacistPin: z
    .string()
    .regex(/^\d{4}$/, "4-digit Pharmacist/Admin PIN is required"),
  type: z.enum(["REFUND", "EXCHANGE"]),
  restocked: z.boolean(),
  reason: z.string().trim().min(3, "Reason is required"),
  paymentMethod: z
    .enum(["CASH", "GCASH", "MAYA", "BANK_TRANSFER"])
    .default("CASH"),
  paymentReference: z.string().trim().optional().nullable(),
  returnedItems: z
    .array(
      z.object({
        transactionItemId: z.string().uuid(),
        qtyBaseUnits: z.coerce.number().int().positive(),
      })
    )
    .min(1, "Select at least one item to return."),
  exchangeItems: z
    .array(
      z.object({
        productId: z.string().uuid(),
        qtyBaseUnits: z.coerce.number().int().positive(),
      })
    )
    .optional()
    .default([]),
});

export async function GET() {
  try {
    await requireAuth();
    const db = getDb();

    const approverUsers = alias(users, "approver_users");
    const processorUsers = alias(users, "processor_users");

    const rows = await db
      .select({
        id: returns.id,
        returnRefCode: returns.returnRefCode,
        originalTransactionId: returns.originalTransactionId,
        originalRefCode: transactions.refCode,
        type: returns.type,
        restocked: returns.restocked,
        reason: returns.reason,
        returnedAmount: returns.returnedAmount,
        exchangeAmount: returns.exchangeAmount,
        amountAdjusted: returns.amountAdjusted,
        paymentMethod: returns.paymentMethod,
        paymentReference: returns.paymentReference,
        createdAt: returns.createdAt,
        processedByName: processorUsers.fullName,
        approvedByName: approverUsers.fullName,
      })
      .from(returns)
      .innerJoin(
        transactions,
        eq(returns.originalTransactionId, transactions.id)
      )
      .innerJoin(
        processorUsers,
        eq(returns.processedByUserId, processorUsers.id)
      )
      .innerJoin(
        approverUsers,
        eq(returns.approvedByPharmacistId, approverUsers.id)
      )
      .orderBy(desc(returns.createdAt))
      .limit(50);

    return NextResponse.json({
      returns: rows.map((r) => ({
        ...r,
        returnedAmount: Number(r.returnedAmount),
        exchangeAmount: Number(r.exchangeAmount),
        amountAdjusted: Number(r.amountAdjusted),
      })),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/returns");
  }
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  try {
    const actor = await requireAuth();
    const body = await request.json();
    const data = createReturnSchema.parse(body);

    if (data.type === "EXCHANGE" && data.exchangeItems.length === 0) {
      return NextResponse.json(
        { error: "Select replacement medicine(s) for an Exchange." },
        { status: 400 }
      );
    }

    const approver = await verifyOverridePin(data.pharmacistPin, [
      "ADMIN",
      "PHARMACIST",
    ]);
    const db = getDb();

    if (!approver) {
      await db.insert(auditLogs).values({
        actorUserId: actor.id,
        action: "PIN_OVERRIDE_FAILED",
        entityType: "return",
        entityId: data.originalTransactionId,
        summary: `Failed 4-digit PIN override for return/exchange by ${actor.fullName}`,
      });
      metric("returns.processed", 1, { outcome: "pin_rejected" });
      return NextResponse.json(
        { error: "Invalid Pharmacist or Admin 4-digit PIN." },
        { status: 403 }
      );
    }

    const todayYmd = getManilaDateString();
    const compactDate = getManilaCompactDate();
    const retPrefix = `RET-${compactDate}-`;

    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(94022026)`);

      const latestRetRes = await tx.execute(
        sql`SELECT return_ref_code FROM returns WHERE return_ref_code LIKE ${`${retPrefix}%`} ORDER BY return_ref_code DESC LIMIT 1`
      );
      const lastRet = (
        latestRetRes.rows[0] as { return_ref_code?: string } | undefined
      )?.return_ref_code;
      const nextSeq = lastRet
        ? Number.parseInt(lastRet.slice(retPrefix.length), 10) + 1
        : 1;
      const returnRefCode = `${retPrefix}${String(nextSeq).padStart(3, "0")}`;

      const [origTxn] = await tx
        .select()
        .from(transactions)
        .where(eq(transactions.id, data.originalTransactionId))
        .limit(1);

      if (!origTxn) {
        throw new Error("NOT_FOUND: Original transaction not found.");
      }
      if (origTxn.status === "VOIDED") {
        throw new Error(
          "BAD_REQUEST: Cannot process a return on a voided transaction."
        );
      }

      const origItems = await tx
        .select()
        .from(transactionItems)
        .where(eq(transactionItems.transactionId, origTxn.id));
      const origItemMap = new Map(origItems.map((it) => [it.id, it]));

      let returnedAmount = 0;
      const returnItemRows: Array<{
        originalTransactionItemId: string | null;
        productId: string;
        batchId: string;
        direction: "RETURNED" | "EXCHANGE_OUT";
        qtyBaseUnits: number;
        unitPrice: string;
        lineAmount: string;
      }> = [];

      for (const reqItem of data.returnedItems) {
        const origItem = origItemMap.get(reqItem.transactionItemId);
        if (!origItem) {
          throw new Error("NOT_FOUND: Returned transaction item not found.");
        }
        const remainingReturnable =
          origItem.qtyDeducted - origItem.qtyReturned;
        if (reqItem.qtyBaseUnits > remainingReturnable) {
          throw new Error(
            `BAD_REQUEST: Return quantity (${reqItem.qtyBaseUnits}) exceeds returnable units (${remainingReturnable}).`
          );
        }

        // Pro-rate exact paid amount per base unit (preserves SC/PWD net pricing)
        const paidPerUnit = Number(origItem.subtotal) / origItem.qtyDeducted;
        const lineRefund = round2(paidPerUnit * reqItem.qtyBaseUnits);
        returnedAmount = round2(returnedAmount + lineRefund);

        await tx
          .update(transactionItems)
          .set({ qtyReturned: origItem.qtyReturned + reqItem.qtyBaseUnits })
          .where(eq(transactionItems.id, origItem.id));

        if (data.restocked) {
          await tx
            .update(inventoryBatches)
            .set({
              quantityRemaining: sql`${inventoryBatches.quantityRemaining} + ${reqItem.qtyBaseUnits}`,
            })
            .where(eq(inventoryBatches.id, origItem.batchId));

          await tx.insert(stockAdjustments).values({
            productId: origItem.productId,
            batchId: origItem.batchId,
            userId: approver.id,
            adjustmentType: "RETURN_RESTOCK",
            quantityDelta: reqItem.qtyBaseUnits,
            notes: `${returnRefCode} (${origTxn.refCode}): ${data.reason}`,
          });
        } else {
          await tx.insert(stockAdjustments).values({
            productId: origItem.productId,
            batchId: origItem.batchId,
            userId: approver.id,
            adjustmentType: "RETURN_QUARANTINE",
            quantityDelta: 0,
            notes: `${returnRefCode} Quarantined (${origTxn.refCode}): ${data.reason}`,
          });
        }

        returnItemRows.push({
          originalTransactionItemId: origItem.id,
          productId: origItem.productId,
          batchId: origItem.batchId,
          direction: "RETURNED",
          qtyBaseUnits: reqItem.qtyBaseUnits,
          unitPrice: round2(paidPerUnit).toFixed(2),
          lineAmount: lineRefund.toFixed(2),
        });
      }

      let exchangeAmount = 0;
      if (data.type === "EXCHANGE") {
        for (const ex of data.exchangeItems) {
          const [prod] = await tx
            .select()
            .from(products)
            .where(eq(products.id, ex.productId))
            .limit(1);
          if (!prod) {
            throw new Error("NOT_FOUND: Replacement product not found.");
          }

          const lockedRows = await tx.execute(
            sql`SELECT id, batch_number, expiry_date::text AS expiry_date, quantity_remaining, supplier_cost, received_at
                FROM inventory_batches
                WHERE product_id = ${prod.id} AND quantity_remaining > 0 AND expiry_date > ${todayYmd}::date
                ORDER BY expiry_date ASC, received_at ASC
                FOR UPDATE`
          );

          const candidates = lockedRows.rows.map((r) => ({
            id: String(r.id),
            batchNumber: String(r.batch_number),
            expiryDate: String(r.expiry_date),
            quantityRemaining: Number(r.quantity_remaining),
            supplierCost: String(r.supplier_cost),
            receivedAt: new Date(String(r.received_at)),
          }));

          const allocs = allocateFefoBatches(
            candidates,
            ex.qtyBaseUnits,
            todayYmd,
            `${prod.brandName} (${prod.dosage})`
          );

          for (const alloc of allocs) {
            const target = candidates.find((c) => c.id === alloc.batchId);
            if (target) {
              target.quantityRemaining -= alloc.qtyDeducted;
              await tx
                .update(inventoryBatches)
                .set({ quantityRemaining: target.quantityRemaining })
                .where(eq(inventoryBatches.id, target.id));
            }

            const exPricing = computeLinePricing({
              unitPrice: Number(prod.sellingPrice),
              qtyBaseUnits: alloc.qtyDeducted,
              isVatExemptEligible: prod.isVatExemptEligible,
              isScPwd: origTxn.isScPwd,
            });
            exchangeAmount = round2(exchangeAmount + exPricing.netSubtotal);

            returnItemRows.push({
              originalTransactionItemId: null,
              productId: prod.id,
              batchId: alloc.batchId,
              direction: "EXCHANGE_OUT",
              qtyBaseUnits: alloc.qtyDeducted,
              unitPrice: Number(prod.sellingPrice).toFixed(2),
              lineAmount: exPricing.netSubtotal.toFixed(2),
            });
          }
        }
      }

      // Positive => customer pays difference; Negative => cash/ewallet refund to customer
      const amountAdjusted =
        data.type === "REFUND"
          ? round2(-returnedAmount)
          : round2(exchangeAmount - returnedAmount);

      const [retRow] = await tx
        .insert(returns)
        .values({
          returnRefCode,
          originalTransactionId: origTxn.id,
          processedByUserId: actor.id,
          approvedByPharmacistId: approver.id,
          type: data.type,
          restocked: data.restocked,
          reason: data.reason,
          returnedAmount: returnedAmount.toFixed(2),
          exchangeAmount: exchangeAmount.toFixed(2),
          amountAdjusted: amountAdjusted.toFixed(2),
          paymentMethod: data.paymentMethod,
          paymentReference: data.paymentReference || null,
        })
        .returning();

      for (const rItem of returnItemRows) {
        await tx.insert(returnItems).values({
          returnId: retRow.id,
          ...rItem,
        });
      }

      // Recompute whether original transaction is fully or partially returned
      const refreshedItems = await tx
        .select()
        .from(transactionItems)
        .where(eq(transactionItems.transactionId, origTxn.id));
      const allReturned = refreshedItems.every(
        (it) => it.qtyReturned >= it.qtyDeducted
      );

      await tx
        .update(transactions)
        .set({
          status: allReturned ? "RETURNED" : "PARTIALLY_RETURNED",
        })
        .where(eq(transactions.id, origTxn.id));

      await tx.insert(auditLogs).values({
        actorUserId: actor.id,
        approvedByUserId: approver.id,
        action: data.type === "EXCHANGE" ? "RETURN_EXCHANGE" : "RETURN_REFUND",
        entityType: "return",
        entityId: retRow.id,
        summary: `${returnRefCode} (${data.type}) on ${origTxn.refCode} — Net Adj: ₱${amountAdjusted.toFixed(2)} — ${data.restocked ? "Returned to Stock" : "Quarantined"} — Reason: ${data.reason}`,
      });

      return {
        ...retRow,
        returnedAmount,
        exchangeAmount,
        amountAdjusted,
        approvedByName: approver.fullName,
      };
    });

    metric("returns.processed", 1, {
      type: data.type,
      restocked: String(data.restocked),
      outcome: "success",
    });
    metric("returns.duration_ms", performance.now() - startedAt);
    return NextResponse.json({ returnRecord: result }, { status: 201 });
  } catch (error) {
    metric("returns.processed", 1, { outcome: "error" });
    return handleApiError(error, "POST /api/returns");
  }
}
