import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { inventoryBatches, productBarcodes, products } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getManilaDateString } from "@/lib/time";

export async function GET(request: Request) {
  try {
    await requireAuth();
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") ?? "").trim();
    const qLower = q.toLowerCase();

    const db = getDb();
    const todayYmd = getManilaDateString();

    const [allProducts, allBarcodes, allBatches] = await Promise.all([
      db
        .select()
        .from(products)
        .where(eq(products.isActive, true))
        .orderBy(asc(products.brandName)),
      db
        .select()
        .from(productBarcodes)
        .orderBy(asc(productBarcodes.unitMultiplier)),
      db
        .select()
        .from(inventoryBatches)
        .orderBy(asc(inventoryBatches.expiryDate)),
    ]);

    const stockByProduct = new Map<
      string,
      { sellableQty: number; nearestExpiry: string | null }
    >();
    for (const batch of allBatches) {
      if (batch.quantityRemaining <= 0 || batch.expiryDate <= todayYmd) continue;
      const cur = stockByProduct.get(batch.productId) ?? {
        sellableQty: 0,
        nearestExpiry: null,
      };
      cur.sellableQty += batch.quantityRemaining;
      if (!cur.nearestExpiry || batch.expiryDate < cur.nearestExpiry) {
        cur.nearestExpiry = batch.expiryDate;
      }
      stockByProduct.set(batch.productId, cur);
    }

    const barcodesByProduct = new Map<string, typeof allBarcodes>();
    let exactMatchBarcode: (typeof allBarcodes)[number] | null = null;
    for (const b of allBarcodes) {
      const list = barcodesByProduct.get(b.productId) ?? [];
      list.push(b);
      barcodesByProduct.set(b.productId, list);
      if (qLower && b.barcode.toLowerCase() === qLower) {
        exactMatchBarcode = b;
      }
    }

    const productMap = new Map(allProducts.map((p) => [p.id, p]));

    const exactMatch =
      exactMatchBarcode && productMap.get(exactMatchBarcode.productId)
        ? (() => {
            const p = productMap.get(exactMatchBarcode.productId)!;
            const stock = stockByProduct.get(p.id) ?? {
              sellableQty: 0,
              nearestExpiry: null,
            };
            return {
              product: {
                ...p,
                sellingPrice: Number(p.sellingPrice),
                costPrice: Number(p.costPrice),
                sellableQty: stock.sellableQty,
                nearestExpiry: stock.nearestExpiry,
              },
              barcode: {
                ...exactMatchBarcode,
                unitPriceOverride: exactMatchBarcode.unitPriceOverride
                  ? Number(exactMatchBarcode.unitPriceOverride)
                  : null,
              },
            };
          })()
        : null;

    const results = allProducts
      .map((p) => {
        const pBarcodes = barcodesByProduct.get(p.id) ?? [];
        const stock = stockByProduct.get(p.id) ?? {
          sellableQty: 0,
          nearestExpiry: null,
        };
        return {
          ...p,
          sellingPrice: Number(p.sellingPrice),
          costPrice: Number(p.costPrice),
          sellableQty: stock.sellableQty,
          nearestExpiry: stock.nearestExpiry,
          barcodes: pBarcodes.map((b) => ({
            ...b,
            unitPriceOverride: b.unitPriceOverride
              ? Number(b.unitPriceOverride)
              : null,
          })),
        };
      })
      .filter((p) => {
        if (!qLower) return true;
        return (
          p.brandName.toLowerCase().includes(qLower) ||
          p.genericName.toLowerCase().includes(qLower) ||
          p.dosage.toLowerCase().includes(qLower) ||
          p.category.toLowerCase().includes(qLower) ||
          p.barcodes.some((b) => b.barcode.toLowerCase().includes(qLower))
        );
      })
      .slice(0, 30);

    return NextResponse.json({
      exactMatch,
      results,
      todayYmd,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/pos/lookup");
  }
}
