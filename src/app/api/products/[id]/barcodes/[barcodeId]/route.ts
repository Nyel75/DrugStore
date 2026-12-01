import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLogs, productBarcodes } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; barcodeId: string }> }
) {
  try {
    const user = await requireAuth(["ADMIN", "PHARMACIST"]);
    const { id, barcodeId } = await context.params;
    const db = getDb();

    const [deleted] = await db
      .delete(productBarcodes)
      .where(
        and(
          eq(productBarcodes.id, barcodeId),
          eq(productBarcodes.productId, id)
        )
      )
      .returning();

    if (!deleted) {
      return NextResponse.json(
        { error: "Barcode mapping not found." },
        { status: 404 }
      );
    }

    await db.insert(auditLogs).values({
      actorUserId: user.id,
      action: "BARCODE_REMOVED",
      entityType: "product_barcode",
      entityId: barcodeId,
      summary: `Removed barcode ${deleted.barcode} (${deleted.label})`,
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/products/[id]/barcodes/[barcodeId]");
  }
}
