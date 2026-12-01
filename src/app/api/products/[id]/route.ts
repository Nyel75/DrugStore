import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLogs, productBarcodes, products } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

const updateProductSchema = z.object({
  genericName: z.string().trim().min(1).optional(),
  brandName: z.string().trim().min(1).optional(),
  dosage: z.string().trim().min(1).optional(),
  form: z.string().trim().min(1).optional(),
  category: z.string().trim().min(1).optional(),
  baseUnit: z.string().trim().min(1).optional(),
  sellingPrice: z.coerce.number().positive().optional(),
  costPrice: z.coerce.number().nonnegative().optional(),
  isVatExemptEligible: z.boolean().optional(),
  isColdChain: z.boolean().optional(),
  reorderLevel: z.coerce.number().int().nonnegative().optional(),
  isActive: z.boolean().optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth();
    const { id } = await context.params;
    const db = getDb();
    const [product] = await db
      .select()
      .from(products)
      .where(eq(products.id, id))
      .limit(1);

    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const barcodes = await db
      .select()
      .from(productBarcodes)
      .where(eq(productBarcodes.productId, id));

    return NextResponse.json({
      product: {
        ...product,
        sellingPrice: Number(product.sellingPrice),
        costPrice: Number(product.costPrice),
        barcodes,
      },
    });
  } catch (error) {
    return handleApiError(error, "GET /api/products/[id]");
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(["ADMIN", "PHARMACIST"]);
    const { id } = await context.params;
    const body = await request.json();
    const data = updateProductSchema.parse(body);

    const db = getDb();
    const [existing] = await db
      .select()
      .from(products)
      .where(eq(products.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const [updated] = await db
      .update(products)
      .set({
        genericName: data.genericName ?? existing.genericName,
        brandName: data.brandName ?? existing.brandName,
        dosage: data.dosage ?? existing.dosage,
        form: data.form ?? existing.form,
        category: data.category ?? existing.category,
        baseUnit: data.baseUnit ?? existing.baseUnit,
        sellingPrice:
          data.sellingPrice !== undefined
            ? data.sellingPrice.toFixed(2)
            : existing.sellingPrice,
        costPrice:
          data.costPrice !== undefined
            ? data.costPrice.toFixed(2)
            : existing.costPrice,
        isVatExemptEligible:
          data.isVatExemptEligible ?? existing.isVatExemptEligible,
        isColdChain: data.isColdChain ?? existing.isColdChain,
        reorderLevel: data.reorderLevel ?? existing.reorderLevel,
        isActive: data.isActive ?? existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(products.id, id))
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: user.id,
      action: "PRODUCT_UPDATED",
      entityType: "product",
      entityId: id,
      summary: `Updated ${updated.brandName} (${updated.dosage})`,
      metadata: data,
    });

    return NextResponse.json({ product: updated });
  } catch (error) {
    return handleApiError(error, "PATCH /api/products/[id]");
  }
}
