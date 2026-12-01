import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLogs, productBarcodes, products } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

const createBarcodeSchema = z.object({
  barcode: z.string().trim().min(1),
  label: z.string().trim().min(1),
  unitMultiplier: z.coerce.number().int().positive(),
  unitPriceOverride: z.coerce.number().positive().nullable().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(["ADMIN", "PHARMACIST"]);
    const { id } = await context.params;
    const body = await request.json();
    const data = createBarcodeSchema.parse(body);

    const db = getDb();
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, id))
      .limit(1);
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const [dup] = await db
      .select()
      .from(productBarcodes)
      .where(eq(productBarcodes.barcode, data.barcode))
      .limit(1);
    if (dup) {
      return NextResponse.json(
        { error: `Barcode ${data.barcode} is already assigned.` },
        { status: 409 }
      );
    }

    const [created] = await db
      .insert(productBarcodes)
      .values({
        productId: id,
        barcode: data.barcode,
        label: data.label,
        unitMultiplier: data.unitMultiplier,
        unitPriceOverride:
          data.unitPriceOverride !== undefined &&
          data.unitPriceOverride !== null
            ? data.unitPriceOverride.toFixed(2)
            : null,
      })
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: user.id,
      action: "BARCODE_ADDED",
      entityType: "product_barcode",
      entityId: created.id,
      summary: `Assigned barcode ${created.barcode} (${created.label}, ×${created.unitMultiplier}) to ${product.brandName}`,
    });

    return NextResponse.json({ barcode: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "POST /api/products/[id]/barcodes");
  }
}
