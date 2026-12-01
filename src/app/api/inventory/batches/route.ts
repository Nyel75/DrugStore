import { NextResponse } from "next/server";
import { z } from "zod";
import { and, asc, desc, eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import {
  auditLogs,
  inventoryBatches,
  products,
  stockAdjustments,
  users,
} from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { classifyExpiryDays } from "@/lib/format";
import { round2 } from "@/lib/pricing";
import { daysBetweenDates, getManilaDateString } from "@/lib/time";

const createBatchSchema = z.object({
  productId: z.string().uuid(),
  batchNumber: z.string().trim().min(1),
  supplierName: z.string().trim().optional(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format"),
  quantityInput: z.coerce.number().int().positive(),
  unitMultiplier: z.coerce.number().int().positive().default(1),
  costInput: z.coerce.number().nonnegative(),
  costIsPerPack: z.boolean().default(true),
});

export async function GET(request: Request) {
  try {
    await requireAuth(["ADMIN", "PHARMACIST"]);
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get("productId");

    const db = getDb();
    const todayYmd = getManilaDateString();

    const rows = await db
      .select({
        id: inventoryBatches.id,
        productId: inventoryBatches.productId,
        batchNumber: inventoryBatches.batchNumber,
        supplierName: inventoryBatches.supplierName,
        expiryDate: inventoryBatches.expiryDate,
        quantityInitial: inventoryBatches.quantityInitial,
        quantityRemaining: inventoryBatches.quantityRemaining,
        supplierCost: inventoryBatches.supplierCost,
        receivedAt: inventoryBatches.receivedAt,
        brandName: products.brandName,
        genericName: products.genericName,
        dosage: products.dosage,
        baseUnit: products.baseUnit,
        isColdChain: products.isColdChain,
      })
      .from(inventoryBatches)
      .innerJoin(products, eq(inventoryBatches.productId, products.id))
      .where(
        productId
          ? and(
              eq(inventoryBatches.productId, productId),
              eq(products.isActive, true)
            )
          : eq(products.isActive, true)
      )
      .orderBy(asc(inventoryBatches.expiryDate), desc(inventoryBatches.receivedAt));

    const recentAdjustments = await db
      .select({
        id: stockAdjustments.id,
        productId: stockAdjustments.productId,
        batchId: stockAdjustments.batchId,
        adjustmentType: stockAdjustments.adjustmentType,
        quantityDelta: stockAdjustments.quantityDelta,
        notes: stockAdjustments.notes,
        createdAt: stockAdjustments.createdAt,
        brandName: products.brandName,
        batchNumber: inventoryBatches.batchNumber,
        userName: users.fullName,
      })
      .from(stockAdjustments)
      .innerJoin(products, eq(stockAdjustments.productId, products.id))
      .innerJoin(inventoryBatches, eq(stockAdjustments.batchId, inventoryBatches.id))
      .innerJoin(users, eq(stockAdjustments.userId, users.id))
      .orderBy(desc(stockAdjustments.createdAt))
      .limit(60);

    const batches = rows.map((b) => {
      const daysRemaining = daysBetweenDates(todayYmd, b.expiryDate);
      return {
        ...b,
        supplierCost: Number(b.supplierCost),
        daysRemaining,
        expiryBucket: classifyExpiryDays(daysRemaining),
      };
    });

    return NextResponse.json({
      batches,
      adjustments: recentAdjustments,
      todayYmd,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/inventory/batches");
  }
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  try {
    const user = await requireAuth(["ADMIN", "PHARMACIST"]);
    const body = await request.json();
    const data = createBatchSchema.parse(body);

    const totalBaseUnits = data.quantityInput * data.unitMultiplier;
    const perBaseUnitCost = data.costIsPerPack
      ? round2(data.costInput / data.unitMultiplier)
      : round2(data.costInput);

    const db = getDb();
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, data.productId))
      .limit(1);

    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const batch = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(inventoryBatches)
        .values({
          productId: data.productId,
          batchNumber: data.batchNumber,
          supplierName: data.supplierName || null,
          expiryDate: data.expiryDate,
          quantityInitial: totalBaseUnits,
          quantityRemaining: totalBaseUnits,
          supplierCost: perBaseUnitCost.toFixed(2),
          receivedByUserId: user.id,
        })
        .returning();

      await tx.insert(stockAdjustments).values({
        productId: data.productId,
        batchId: inserted.id,
        userId: user.id,
        adjustmentType: "STOCK_IN",
        quantityDelta: totalBaseUnits,
        notes: `Stock-in ${data.quantityInput} × ${data.unitMultiplier} ${product.baseUnit}(s) — Lot ${data.batchNumber}${data.supplierName ? ` from ${data.supplierName}` : ""}`,
      });

      await tx.insert(auditLogs).values({
        actorUserId: user.id,
        action: "STOCK_IN",
        entityType: "inventory_batch",
        entityId: inserted.id,
        summary: `Received +${totalBaseUnits} ${product.baseUnit}(s) of ${product.brandName} (Batch ${data.batchNumber}, Exp ${data.expiryDate})`,
      });

      return inserted;
    });

    metric("inventory.stock_in", 1, { outcome: "success" });
    metric("inventory.stock_in.duration_ms", performance.now() - startedAt);
    return NextResponse.json({ batch }, { status: 201 });
  } catch (error) {
    metric("inventory.stock_in", 1, { outcome: "error" });
    return handleApiError(error, "POST /api/inventory/batches");
  }
}
