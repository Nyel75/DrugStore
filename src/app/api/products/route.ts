import { NextResponse } from "next/server";
import { z } from "zod";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  auditLogs,
  inventoryBatches,
  productBarcodes,
  products,
} from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { daysBetweenDates, getManilaDateString } from "@/lib/time";

const createProductSchema = z.object({
  genericName: z.string().trim().min(1),
  brandName: z.string().trim().min(1),
  dosage: z.string().trim().min(1),
  form: z.string().trim().min(1),
  category: z.string().trim().min(1),
  baseUnit: z.string().trim().min(1),
  sellingPrice: z.coerce.number().positive(),
  costPrice: z.coerce.number().nonnegative(),
  isVatExemptEligible: z.boolean().default(false),
  isColdChain: z.boolean().default(false),
  reorderLevel: z.coerce.number().int().nonnegative().default(30),
  initialBarcode: z
    .object({
      barcode: z.string().trim().min(1),
      label: z.string().trim().min(1),
      unitMultiplier: z.coerce.number().int().positive().default(1),
    })
    .optional(),
});

export async function GET(request: Request) {
  try {
    await requireAuth();
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") ?? "").trim().toLowerCase();

    const db = getDb();
    const [allProducts, allBarcodes, allBatches] = await Promise.all([
      db
        .select()
        .from(products)
        .where(eq(products.isActive, true))
        .orderBy(asc(products.brandName)),
      db.select().from(productBarcodes).orderBy(asc(productBarcodes.unitMultiplier)),
      db.select().from(inventoryBatches).orderBy(asc(inventoryBatches.expiryDate)),
    ]);

    const todayYmd = getManilaDateString();

    const barcodesByProduct = new Map<string, typeof allBarcodes>();
    for (const b of allBarcodes) {
      const list = barcodesByProduct.get(b.productId) ?? [];
      list.push(b);
      barcodesByProduct.set(b.productId, list);
    }

    const batchesByProduct = new Map<string, typeof allBatches>();
    for (const batch of allBatches) {
      const list = batchesByProduct.get(batch.productId) ?? [];
      list.push(batch);
      batchesByProduct.set(batch.productId, list);
    }

    const enriched = allProducts
      .map((p) => {
        const pBarcodes = barcodesByProduct.get(p.id) ?? [];
        const pBatches = batchesByProduct.get(p.id) ?? [];

        let sellableQty = 0;
        let expiredQty = 0;
        let nearestExpiry: string | null = null;
        let nearestDays: number | null = null;

        for (const batch of pBatches) {
          if (batch.quantityRemaining <= 0) continue;
          if (batch.expiryDate > todayYmd) {
            sellableQty += batch.quantityRemaining;
            if (!nearestExpiry || batch.expiryDate < nearestExpiry) {
              nearestExpiry = batch.expiryDate;
              nearestDays = daysBetweenDates(todayYmd, batch.expiryDate);
            }
          } else {
            expiredQty += batch.quantityRemaining;
          }
        }

        let stockStatus: "OK" | "LOW" | "OUT" = "OK";
        if (sellableQty === 0) stockStatus = "OUT";
        else if (sellableQty <= p.reorderLevel) stockStatus = "LOW";

        return {
          ...p,
          sellingPrice: Number(p.sellingPrice),
          costPrice: Number(p.costPrice),
          barcodes: pBarcodes,
          sellableQty,
          expiredQty,
          nearestExpiry,
          nearestDays,
          stockStatus,
          expiringSoon: nearestDays !== null && nearestDays <= 90,
        };
      })
      .filter((p) => {
        if (!q) return true;
        const barcodeHit = p.barcodes.some((b) =>
          b.barcode.toLowerCase().includes(q)
        );
        return (
          barcodeHit ||
          p.brandName.toLowerCase().includes(q) ||
          p.genericName.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.dosage.toLowerCase().includes(q)
        );
      });

    return NextResponse.json({ products: enriched, todayYmd });
  } catch (error) {
    return handleApiError(error, "GET /api/products");
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth(["ADMIN", "PHARMACIST"]);
    const body = await request.json();
    const data = createProductSchema.parse(body);

    const db = getDb();

    if (data.initialBarcode) {
      const existingBarcode = await db
        .select({ id: productBarcodes.id })
        .from(productBarcodes)
        .where(eq(productBarcodes.barcode, data.initialBarcode.barcode))
        .limit(1);
      if (existingBarcode[0]) {
        return NextResponse.json(
          { error: `Barcode ${data.initialBarcode.barcode} already exists.` },
          { status: 409 }
        );
      }
    }

    const created = await db.transaction(async (tx) => {
      const [product] = await tx
        .insert(products)
        .values({
          genericName: data.genericName,
          brandName: data.brandName,
          dosage: data.dosage,
          form: data.form,
          category: data.category,
          baseUnit: data.baseUnit,
          sellingPrice: data.sellingPrice.toFixed(2),
          costPrice: data.costPrice.toFixed(2),
          isVatExemptEligible: data.isVatExemptEligible,
          isColdChain: data.isColdChain,
          reorderLevel: data.reorderLevel,
        })
        .returning();

      if (data.initialBarcode) {
        await tx.insert(productBarcodes).values({
          productId: product.id,
          barcode: data.initialBarcode.barcode,
          label: data.initialBarcode.label,
          unitMultiplier: data.initialBarcode.unitMultiplier,
        });
      }

      await tx.insert(auditLogs).values({
        actorUserId: user.id,
        action: "PRODUCT_CREATED",
        entityType: "product",
        entityId: product.id,
        summary: `Added medicine ${product.brandName} (${product.genericName} ${product.dosage})`,
      });

      return product;
    });

    return NextResponse.json({ product: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/products");
  }
}
