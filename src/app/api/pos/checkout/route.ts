import { NextResponse } from "next/server";
import { z } from "zod";
import { eq, sql } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import {
  auditLogs,
  inventoryBatches,
  productBarcodes,
  products,
  transactionItems,
  transactions,
} from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import {
  allocateFefoBatches,
  computeLinePricing,
  round2,
} from "@/lib/pricing";
import { getManilaCompactDate, getManilaDateString } from "@/lib/time";

const checkoutSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        barcodeScanned: z.string().optional().nullable(),
        unitLabel: z.string().trim().min(1),
        unitMultiplier: z.coerce.number().int().positive(),
        qtyUnits: z.coerce.number().int().positive(),
      })
    )
    .min(1, "Cart cannot be empty."),
  paymentMethod: z.enum(["CASH", "GCASH", "MAYA", "BANK_TRANSFER"]),
  cashTendered: z.coerce.number().nonnegative().optional().nullable(),
  paymentReference: z.string().trim().optional().nullable(),
  isScPwd: z.boolean().default(false),
  scPwdName: z.string().trim().optional().nullable(),
  scPwdId: z.string().trim().optional().nullable(),
  scPwdType: z.enum(["SC", "PWD"]).optional().nullable(),
  prescriptionNote: z.string().trim().optional().nullable(),
});

export async function POST(request: Request) {
  const startedAt = performance.now();
  try {
    const user = await requireAuth();
    const body = await request.json();
    const data = checkoutSchema.parse(body);

    if (data.isScPwd) {
      if (!data.scPwdName || !data.scPwdId) {
        return NextResponse.json(
          {
            error:
              "Customer Full Name and OSCA/PWD ID Number are required for SC/PWD discounts.",
          },
          { status: 400 }
        );
      }
    }

    if (data.paymentMethod !== "CASH" && !data.paymentReference) {
      return NextResponse.json(
        {
          error: `Reference number is required for ${data.paymentMethod} payments.`,
        },
        { status: 400 }
      );
    }

    const db = getDb();
    const todayYmd = getManilaDateString();
    const compactDate = getManilaCompactDate();
    const refPrefix = `TXN-${compactDate}-`;

    const receipt = await db.transaction(async (tx) => {
      // Prevent concurrent daily ref_code collisions
      await tx.execute(sql`SELECT pg_advisory_xact_lock(94012026)`);

      const latestRefRes = await tx.execute(
        sql`SELECT ref_code FROM transactions WHERE ref_code LIKE ${`${refPrefix}%`} ORDER BY ref_code DESC LIMIT 1`
      );
      const lastRef = (latestRefRes.rows[0] as { ref_code?: string } | undefined)
        ?.ref_code;
      const nextSeq = lastRef
        ? Number.parseInt(lastRef.slice(refPrefix.length), 10) + 1
        : 1;
      const refCode = `${refPrefix}${String(nextSeq).padStart(3, "0")}`;

      // Aggregate requested base units per product so multi-line scans of same medicine allocate cleanly
      const preparedLines: Array<{
        product: typeof products.$inferSelect;
        barcodeScanned: string | null;
        unitLabel: string;
        unitMultiplier: number;
        qtyUnitsSold: number;
        qtyBaseUnits: number;
        effectiveBaseUnitPrice: number;
        allocations: ReturnType<typeof allocateFefoBatches>;
      }> = [];

      // Lock & track remaining qty across lines in the same cart if same product appears under box + piece
      const lockedBatchesByProduct = new Map<
        string,
        Array<{
          id: string;
          batchNumber: string;
          expiryDate: string;
          quantityRemaining: number;
          supplierCost: string;
          receivedAt: Date;
        }>
      >();

      for (const item of data.items) {
        const [product] = await tx
          .select()
          .from(products)
          .where(eq(products.id, item.productId))
          .limit(1);

        if (!product || !product.isActive) {
          throw new Error("NOT_FOUND: One of the selected medicines was not found.");
        }

        let effectiveBaseUnitPrice = Number(product.sellingPrice);
        if (item.barcodeScanned) {
          const [barcodeRow] = await tx
            .select()
            .from(productBarcodes)
            .where(eq(productBarcodes.barcode, item.barcodeScanned))
            .limit(1);
          if (barcodeRow?.unitPriceOverride) {
            effectiveBaseUnitPrice = round2(
              Number(barcodeRow.unitPriceOverride) / barcodeRow.unitMultiplier
            );
          }
        }

        let candidateBatches = lockedBatchesByProduct.get(product.id);
        if (!candidateBatches) {
          const lockedRows = await tx.execute(
            sql`SELECT id, batch_number, expiry_date::text AS expiry_date, quantity_remaining, supplier_cost, received_at
                FROM inventory_batches
                WHERE product_id = ${product.id} AND quantity_remaining > 0 AND expiry_date > ${todayYmd}::date
                ORDER BY expiry_date ASC, received_at ASC
                FOR UPDATE`
          );
          candidateBatches = lockedRows.rows.map((r) => ({
            id: String(r.id),
            batchNumber: String(r.batch_number),
            expiryDate: String(r.expiry_date),
            quantityRemaining: Number(r.quantity_remaining),
            supplierCost: String(r.supplier_cost),
            receivedAt: new Date(String(r.received_at)),
          }));
          lockedBatchesByProduct.set(product.id, candidateBatches);
        }

        const qtyBaseUnits = item.qtyUnits * item.unitMultiplier;
        const allocations = allocateFefoBatches(
          candidateBatches,
          qtyBaseUnits,
          todayYmd,
          `${product.brandName} (${product.dosage})`
        );

        // Decrement in-memory locked batch counters + persist to DB
        for (const alloc of allocations) {
          const target = candidateBatches.find((b) => b.id === alloc.batchId);
          if (target) {
            target.quantityRemaining -= alloc.qtyDeducted;
            await tx
              .update(inventoryBatches)
              .set({ quantityRemaining: target.quantityRemaining })
              .where(eq(inventoryBatches.id, target.id));
          }
        }

        preparedLines.push({
          product,
          barcodeScanned: item.barcodeScanned ?? null,
          unitLabel: item.unitLabel,
          unitMultiplier: item.unitMultiplier,
          qtyUnitsSold: item.qtyUnits,
          qtyBaseUnits,
          effectiveBaseUnitPrice,
          allocations,
        });
      }

      // Compute exact line-by-line & transaction totals
      let grossAmount = 0;
      let vatableSales = 0;
      let vatAmount = 0;
      let vatExemptSales = 0;
      let lessVatAmount = 0;
      let discountAmount = 0;
      let netAmount = 0;
      let totalCost = 0;

      const sliceRows: Array<{
        productId: string;
        brandName: string;
        genericName: string;
        dosage: string;
        batchId: string;
        batchNumber: string;
        expiryDate: string;
        barcodeScanned: string | null;
        unitLabel: string;
        unitMultiplier: number;
        qtyUnitsSold: number;
        qtyDeducted: number;
        unitPrice: number;
        batchCost: number;
        grossSubtotal: number;
        isVatExemptApplied: boolean;
        lessVat: number;
        discountAmount: number;
        subtotal: number;
      }> = [];

      for (const line of preparedLines) {
        for (const alloc of line.allocations) {
          const pricing = computeLinePricing({
            unitPrice: line.effectiveBaseUnitPrice,
            qtyBaseUnits: alloc.qtyDeducted,
            isVatExemptEligible: line.product.isVatExemptEligible,
            isScPwd: data.isScPwd,
          });

          grossAmount = round2(grossAmount + pricing.grossSubtotal);
          vatableSales = round2(vatableSales + pricing.vatableSales);
          vatAmount = round2(vatAmount + pricing.vatAmount);
          vatExemptSales = round2(vatExemptSales + pricing.vatExemptSales);
          lessVatAmount = round2(lessVatAmount + pricing.lessVat);
          discountAmount = round2(discountAmount + pricing.discountAmount);
          netAmount = round2(netAmount + pricing.netSubtotal);
          totalCost = round2(totalCost + alloc.supplierCost * alloc.qtyDeducted);

          sliceRows.push({
            productId: line.product.id,
            brandName: line.product.brandName,
            genericName: line.product.genericName,
            dosage: line.product.dosage,
            batchId: alloc.batchId,
            batchNumber: alloc.batchNumber,
            expiryDate: alloc.expiryDate,
            barcodeScanned: line.barcodeScanned,
            unitLabel: line.unitLabel,
            unitMultiplier: line.unitMultiplier,
            qtyUnitsSold: line.qtyUnitsSold,
            qtyDeducted: alloc.qtyDeducted,
            unitPrice: line.effectiveBaseUnitPrice,
            batchCost: alloc.supplierCost,
            grossSubtotal: pricing.grossSubtotal,
            isVatExemptApplied: pricing.isVatExemptApplied,
            lessVat: pricing.lessVat,
            discountAmount: pricing.discountAmount,
            subtotal: pricing.netSubtotal,
          });
        }
      }

      let cashTendered: number | null = null;
      let changeDue: number | null = null;
      if (data.paymentMethod === "CASH") {
        cashTendered = round2(data.cashTendered ?? netAmount);
        if (cashTendered + 0.001 < netAmount) {
          throw new Error(
            `BAD_REQUEST: Cash tendered (₱${cashTendered.toFixed(2)}) is less than Total Due (₱${netAmount.toFixed(2)}).`
          );
        }
        changeDue = round2(Math.max(0, cashTendered - netAmount));
      }

      const [txn] = await tx
        .insert(transactions)
        .values({
          refCode,
          cashierId: user.id,
          status: "COMPLETED",
          grossAmount: grossAmount.toFixed(2),
          vatableSales: vatableSales.toFixed(2),
          vatAmount: vatAmount.toFixed(2),
          vatExemptSales: vatExemptSales.toFixed(2),
          lessVatAmount: lessVatAmount.toFixed(2),
          discountAmount: discountAmount.toFixed(2),
          netAmount: netAmount.toFixed(2),
          totalCost: totalCost.toFixed(2),
          paymentMethod: data.paymentMethod,
          cashTendered: cashTendered !== null ? cashTendered.toFixed(2) : null,
          changeDue: changeDue !== null ? changeDue.toFixed(2) : null,
          paymentReference: data.paymentReference || null,
          isScPwd: data.isScPwd,
          scPwdName: data.isScPwd ? data.scPwdName || null : null,
          scPwdId: data.isScPwd ? data.scPwdId || null : null,
          scPwdType: data.isScPwd ? data.scPwdType || "SC" : null,
          prescriptionNote: data.isScPwd ? data.prescriptionNote || null : null,
        })
        .returning();

      for (const s of sliceRows) {
        await tx.insert(transactionItems).values({
          transactionId: txn.id,
          productId: s.productId,
          batchId: s.batchId,
          barcodeScanned: s.barcodeScanned,
          unitLabel: s.unitLabel,
          unitMultiplier: s.unitMultiplier,
          qtyUnitsSold: s.qtyUnitsSold,
          qtyDeducted: s.qtyDeducted,
          unitPrice: s.unitPrice.toFixed(2),
          batchCost: s.batchCost.toFixed(2),
          grossSubtotal: s.grossSubtotal.toFixed(2),
          isVatExemptApplied: s.isVatExemptApplied,
          lessVat: s.lessVat.toFixed(2),
          discountAmount: s.discountAmount.toFixed(2),
          subtotal: s.subtotal.toFixed(2),
        });
      }

      await tx.insert(auditLogs).values({
        actorUserId: user.id,
        action: "SALE_COMPLETED",
        entityType: "transaction",
        entityId: txn.id,
        summary: `Sale ${refCode} completed (${data.paymentMethod}) — Net ₱${netAmount.toFixed(2)}`,
      });

      if (data.isScPwd) {
        await tx.insert(auditLogs).values({
          actorUserId: user.id,
          action: "SC_PWD_DISCOUNT_APPLIED",
          entityType: "transaction",
          entityId: txn.id,
          summary: `${data.scPwdType ?? "SC"} discount applied on ${refCode}: ${data.scPwdName} (${data.scPwdId}) — Less VAT ₱${lessVatAmount.toFixed(2)}, Discount ₱${discountAmount.toFixed(2)}`,
        });
      }

      return {
        id: txn.id,
        refCode: txn.refCode,
        createdAt: txn.createdAt,
        cashierName: user.fullName,
        paymentMethod: txn.paymentMethod,
        paymentReference: txn.paymentReference,
        cashTendered,
        changeDue,
        isScPwd: txn.isScPwd,
        scPwdName: txn.scPwdName,
        scPwdId: txn.scPwdId,
        scPwdType: txn.scPwdType,
        prescriptionNote: txn.prescriptionNote,
        grossAmount,
        vatableSales,
        vatAmount,
        vatExemptSales,
        lessVatAmount,
        netOfVat: round2(grossAmount - lessVatAmount),
        discountAmount,
        netAmount,
        items: sliceRows,
      };
    });

    metric("pos.checkout", 1, {
      outcome: "success",
      paymentMethod: data.paymentMethod,
    });
    metric("pos.checkout.duration_ms", performance.now() - startedAt);
    return NextResponse.json({ receipt }, { status: 201 });
  } catch (error) {
    metric("pos.checkout", 1, { outcome: "error" });
    return handleApiError(error, "POST /api/pos/checkout");
  }
}
