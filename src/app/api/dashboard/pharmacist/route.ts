import { NextResponse } from "next/server";
import { and, asc, eq, gte, ne } from "drizzle-orm";
import { getDb } from "@/db";
import {
  inventoryBatches,
  products,
  transactionItems,
  transactions,
} from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { classifyExpiryDays } from "@/lib/format";
import {
  daysBetweenDates,
  getManilaDateOffset,
  getManilaDateString,
  getManilaDayRange,
} from "@/lib/time";

export async function GET() {
  try {
    await requireAuth(["ADMIN", "PHARMACIST"]);
    const db = getDb();
    const todayYmd = getManilaDateString();
    const { start: thirtyDaysAgo } = getManilaDayRange(getManilaDateOffset(-29));

    const [allProducts, allBatches, recentSold] = await Promise.all([
      db
        .select()
        .from(products)
        .where(eq(products.isActive, true))
        .orderBy(asc(products.brandName)),
      db.select().from(inventoryBatches).orderBy(asc(inventoryBatches.expiryDate)),
      db
        .select({
          productId: transactionItems.productId,
          qtyDeducted: transactionItems.qtyDeducted,
          qtyReturned: transactionItems.qtyReturned,
        })
        .from(transactionItems)
        .innerJoin(
          transactions,
          eq(transactionItems.transactionId, transactions.id)
        )
        .where(
          and(
            gte(transactions.createdAt, thirtyDaysAgo),
            ne(transactions.status, "VOIDED")
          )
        ),
    ]);

    const productMap = new Map(allProducts.map((p) => [p.id, p]));
    const sellableByProduct = new Map<string, number>();

    const expiringBatches: Array<{
      id: string;
      productId: string;
      brandName: string;
      genericName: string;
      dosage: string;
      baseUnit: string;
      batchNumber: string;
      expiryDate: string;
      quantityRemaining: number;
      daysRemaining: number;
      bucket: "EXPIRED" | "30D" | "60D" | "90D" | "VALID";
    }> = [];

    for (const b of allBatches) {
      if (b.quantityRemaining <= 0) continue;
      const days = daysBetweenDates(todayYmd, b.expiryDate);
      if (days > 0) {
        sellableByProduct.set(
          b.productId,
          (sellableByProduct.get(b.productId) ?? 0) + b.quantityRemaining
        );
      }
      const bucket = classifyExpiryDays(days);
      if (bucket !== "VALID") {
        const p = productMap.get(b.productId);
        if (p) {
          expiringBatches.push({
            id: b.id,
            productId: p.id,
            brandName: p.brandName,
            genericName: p.genericName,
            dosage: p.dosage,
            baseUnit: p.baseUnit,
            batchNumber: b.batchNumber,
            expiryDate: b.expiryDate,
            quantityRemaining: b.quantityRemaining,
            daysRemaining: days,
            bucket,
          });
        }
      }
    }

    const outOfStock: Array<{
      id: string;
      brandName: string;
      genericName: string;
      dosage: string;
      baseUnit: string;
      sellableQty: number;
      reorderLevel: number;
    }> = [];

    const lowStock: typeof outOfStock = [];

    for (const p of allProducts) {
      const qty = sellableByProduct.get(p.id) ?? 0;
      const entry = {
        id: p.id,
        brandName: p.brandName,
        genericName: p.genericName,
        dosage: p.dosage,
        baseUnit: p.baseUnit,
        sellableQty: qty,
        reorderLevel: p.reorderLevel,
      };
      if (qty === 0) outOfStock.push(entry);
      else if (qty <= p.reorderLevel) lowStock.push(entry);
    }

    const sold30Map = new Map<string, number>();
    for (const row of recentSold) {
      const netQty = Math.max(0, row.qtyDeducted - row.qtyReturned);
      sold30Map.set(row.productId, (sold30Map.get(row.productId) ?? 0) + netQty);
    }

    const velocityList = allProducts.map((p) => ({
      id: p.id,
      brandName: p.brandName,
      genericName: p.genericName,
      dosage: p.dosage,
      baseUnit: p.baseUnit,
      unitsSold30d: sold30Map.get(p.id) ?? 0,
      sellableQty: sellableByProduct.get(p.id) ?? 0,
    }));

    const fastMoving = [...velocityList]
      .filter((v) => v.unitsSold30d > 0)
      .sort((a, b) => b.unitsSold30d - a.unitsSold30d)
      .slice(0, 7);

    const slowMoving = [...velocityList]
      .sort((a, b) => a.unitsSold30d - b.unitsSold30d)
      .slice(0, 7);

    return NextResponse.json({
      todayYmd,
      counts: {
        outOfStock: outOfStock.length,
        lowStock: lowStock.length,
        expiredBatches: expiringBatches.filter((b) => b.bucket === "EXPIRED")
          .length,
        expiring30: expiringBatches.filter((b) => b.bucket === "30D").length,
        expiring60: expiringBatches.filter((b) => b.bucket === "60D").length,
        expiring90: expiringBatches.filter((b) => b.bucket === "90D").length,
      },
      expiringBatches,
      outOfStock,
      lowStock,
      fastMoving,
      slowMoving,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/dashboard/pharmacist");
  }
}
