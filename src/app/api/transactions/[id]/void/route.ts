import { NextResponse } from "next/server";
import { z } from "zod";
import { eq, sql } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import {
  auditLogs,
  inventoryBatches,
  stockAdjustments,
  transactionItems,
  transactions,
} from "@/db/schema";
import { requireAuth, verifyOverridePin } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

const voidSchema = z.object({
  pin: z.string().regex(/^\d{4}$/, "4-digit Pharmacist/Admin PIN is required"),
  reason: z.string().trim().min(3, "Void reason is required"),
  restock: z.boolean().default(true),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireAuth();
    const { id } = await context.params;
    const body = await request.json();
    const data = voidSchema.parse(body);

    const approver = await verifyOverridePin(data.pin, ["ADMIN", "PHARMACIST"]);
    const db = getDb();

    if (!approver) {
      await db.insert(auditLogs).values({
        actorUserId: actor.id,
        action: "PIN_OVERRIDE_FAILED",
        entityType: "transaction",
        entityId: id,
        summary: `Failed void PIN override by ${actor.fullName}`,
      });
      metric("transactions.void", 1, { outcome: "pin_rejected" });
      return NextResponse.json(
        { error: "Invalid Pharmacist or Admin 4-digit PIN." },
        { status: 403 }
      );
    }

    const updated = await db.transaction(async (tx) => {
      const [txn] = await tx
        .select()
        .from(transactions)
        .where(eq(transactions.id, id))
        .limit(1);

      if (!txn) {
        throw new Error("NOT_FOUND: Transaction not found.");
      }
      if (txn.status === "VOIDED") {
        throw new Error("BAD_REQUEST: Transaction is already voided.");
      }

      const items = await tx
        .select()
        .from(transactionItems)
        .where(eq(transactionItems.transactionId, id));

      for (const item of items) {
        const qtyToRestore = Math.max(0, item.qtyDeducted - item.qtyReturned);
        if (qtyToRestore === 0) continue;

        if (data.restock) {
          await tx
            .update(inventoryBatches)
            .set({
              quantityRemaining: sql`${inventoryBatches.quantityRemaining} + ${qtyToRestore}`,
            })
            .where(eq(inventoryBatches.id, item.batchId));

          await tx.insert(stockAdjustments).values({
            productId: item.productId,
            batchId: item.batchId,
            userId: approver.id,
            adjustmentType: "RETURN_RESTOCK",
            quantityDelta: qtyToRestore,
            notes: `Void ${txn.refCode}: ${data.reason}`,
          });
        } else {
          await tx.insert(stockAdjustments).values({
            productId: item.productId,
            batchId: item.batchId,
            userId: approver.id,
            adjustmentType: "RETURN_QUARANTINE",
            quantityDelta: 0,
            notes: `Void ${txn.refCode} (quarantined): ${data.reason}`,
          });
        }
      }

      const [voidedTxn] = await tx
        .update(transactions)
        .set({
          status: "VOIDED",
          voidedByUserId: approver.id,
          voidReason: data.reason,
        })
        .where(eq(transactions.id, id))
        .returning();

      await tx.insert(auditLogs).values({
        actorUserId: actor.id,
        approvedByUserId: approver.id,
        action: "TRANSACTION_VOIDED",
        entityType: "transaction",
        entityId: id,
        summary: `Voided ${txn.refCode} (₱${txn.netAmount}) — ${data.restock ? "Restocked" : "Quarantined"} — Reason: ${data.reason}`,
      });

      return voidedTxn;
    });

    metric("transactions.void", 1, { outcome: "success" });
    return NextResponse.json({ transaction: updated });
  } catch (error) {
    metric("transactions.void", 1, { outcome: "error" });
    return handleApiError(error, "POST /api/transactions/[id]/void");
  }
}
