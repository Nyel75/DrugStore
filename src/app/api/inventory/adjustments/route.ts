import { NextResponse } from "next/server";
import { z } from "zod";
import { eq, sql } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import {
  auditLogs,
  inventoryBatches,
  products,
  stockAdjustments,
} from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

const adjustmentSchema = z.object({
  batchId: z.string().uuid(),
  adjustmentType: z.enum(["DAMAGED", "EXPIRED", "COUNT_CORRECTION"]),
  quantityDelta: z.coerce.number().int().refine((v) => v !== 0, {
    message: "Quantity adjustment cannot be zero.",
  }),
  notes: z.string().trim().min(2, "Please provide a short reason note."),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth(["ADMIN", "PHARMACIST"]);
    const body = await request.json();
    const data = adjustmentSchema.parse(body);

    const db = getDb();

    const result = await db.transaction(async (tx) => {
      const locked = await tx.execute(
        sql`SELECT id, product_id, batch_number, quantity_remaining FROM inventory_batches WHERE id = ${data.batchId} FOR UPDATE`
      );
      const row = locked.rows[0] as
        | {
            id: string;
            product_id: string;
            batch_number: string;
            quantity_remaining: number;
          }
        | undefined;

      if (!row) {
        throw new Error("NOT_FOUND: Inventory batch not found.");
      }

      const nextQty = Number(row.quantity_remaining) + data.quantityDelta;
      if (nextQty < 0) {
        throw new Error(
          `BAD_REQUEST: Cannot reduce batch below 0 (remaining: ${row.quantity_remaining}).`
        );
      }

      const [updatedBatch] = await tx
        .update(inventoryBatches)
        .set({ quantityRemaining: nextQty })
        .where(eq(inventoryBatches.id, data.batchId))
        .returning();

      const [product] = await tx
        .select()
        .from(products)
        .where(eq(products.id, row.product_id))
        .limit(1);

      const [adjustment] = await tx
        .insert(stockAdjustments)
        .values({
          productId: row.product_id,
          batchId: data.batchId,
          userId: user.id,
          adjustmentType: data.adjustmentType,
          quantityDelta: data.quantityDelta,
          notes: data.notes,
        })
        .returning();

      await tx.insert(auditLogs).values({
        actorUserId: user.id,
        action: "STOCK_ADJUSTMENT",
        entityType: "inventory_batch",
        entityId: data.batchId,
        summary: `${data.adjustmentType} (${data.quantityDelta > 0 ? `+${data.quantityDelta}` : data.quantityDelta}) on ${product?.brandName ?? "Product"} Batch ${row.batch_number}: ${data.notes}`,
      });

      return { batch: updatedBatch, adjustment };
    });

    metric("inventory.adjustment", 1, {
      type: data.adjustmentType,
      outcome: "success",
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    metric("inventory.adjustment", 1, { outcome: "error" });
    return handleApiError(error, "POST /api/inventory/adjustments");
  }
}
