export class InsufficientStockError extends Error {
  productName: string;
  availableQty: number;
  requestedQty: number;

  constructor(productName: string, availableQty: number, requestedQty: number) {
    super(
      `Insufficient sellable stock for ${productName}: requested ${requestedQty}, available ${availableQty}`
    );
    this.name = "InsufficientStockError";
    this.productName = productName;
    this.availableQty = availableQty;
    this.requestedQty = requestedQty;
  }
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface LinePricingInput {
  unitPrice: number;
  qtyBaseUnits: number;
  isVatExemptEligible: boolean;
  isScPwd: boolean;
}

export interface LinePricingResult {
  grossSubtotal: number;
  vatableSales: number;
  vatAmount: number;
  vatExemptSales: number;
  lessVat: number;
  discountAmount: number;
  netSubtotal: number;
  isVatExemptApplied: boolean;
}

/**
 * Computes Philippine BIR/OSCA compliant line pricing.
 * Eligible items under SC/PWD remove 12% VAT (/ 1.12) and apply 20% discount (* 0.80).
 * Non-eligible items in a mixed basket remain standard VATable with 0% discount.
 */
export function computeLinePricing(input: LinePricingInput): LinePricingResult {
  const grossSubtotal = round2(input.unitPrice * input.qtyBaseUnits);

  if (input.isScPwd && input.isVatExemptEligible) {
    const vatExemptSales = round2(grossSubtotal / 1.12);
    const lessVat = round2(grossSubtotal - vatExemptSales);
    const discountAmount = round2(vatExemptSales * 0.2);
    const netSubtotal = round2(vatExemptSales - discountAmount);

    return {
      grossSubtotal,
      vatableSales: 0,
      vatAmount: 0,
      vatExemptSales,
      lessVat,
      discountAmount,
      netSubtotal,
      isVatExemptApplied: true,
    };
  }

  const vatableSales = round2(grossSubtotal / 1.12);
  const vatAmount = round2(grossSubtotal - vatableSales);

  return {
    grossSubtotal,
    vatableSales,
    vatAmount,
    vatExemptSales: 0,
    lessVat: 0,
    discountAmount: 0,
    netSubtotal: grossSubtotal,
    isVatExemptApplied: false,
  };
}

export interface CartTotals {
  grossAmount: number;
  vatableSales: number;
  vatAmount: number;
  vatExemptSales: number;
  lessVatAmount: number;
  netOfVat: number;
  discountAmount: number;
  netAmount: number;
  lines: LinePricingResult[];
}

export function computeCartTotals(
  inputs: Omit<LinePricingInput, "isScPwd">[],
  isScPwd: boolean
): CartTotals {
  const lines = inputs.map((item) =>
    computeLinePricing({ ...item, isScPwd })
  );

  const grossAmount = round2(
    lines.reduce((acc, l) => acc + l.grossSubtotal, 0)
  );
  const vatableSales = round2(
    lines.reduce((acc, l) => acc + l.vatableSales, 0)
  );
  const vatAmount = round2(lines.reduce((acc, l) => acc + l.vatAmount, 0));
  const vatExemptSales = round2(
    lines.reduce((acc, l) => acc + l.vatExemptSales, 0)
  );
  const lessVatAmount = round2(lines.reduce((acc, l) => acc + l.lessVat, 0));
  const discountAmount = round2(
    lines.reduce((acc, l) => acc + l.discountAmount, 0)
  );
  const netAmount = round2(lines.reduce((acc, l) => acc + l.netSubtotal, 0));
  const netOfVat = round2(grossAmount - lessVatAmount);

  return {
    grossAmount,
    vatableSales,
    vatAmount,
    vatExemptSales,
    lessVatAmount,
    netOfVat,
    discountAmount,
    netAmount,
    lines,
  };
}

export interface FefoBatchCandidate {
  id: string;
  batchNumber: string;
  expiryDate: string;
  quantityRemaining: number;
  supplierCost: string | number;
  receivedAt?: Date | string;
}

export interface FefoAllocation {
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  qtyDeducted: number;
  supplierCost: number;
}

/**
 * Allocates requested base-unit quantity across non-expired batches using FEFO
 * (First-Expired, First-Out). Batches expiring on or before `todayYmd` are excluded.
 */
export function allocateFefoBatches(
  batches: FefoBatchCandidate[],
  requiredQty: number,
  todayYmd: string,
  productName = "Product"
): FefoAllocation[] {
  if (requiredQty <= 0) {
    throw new Error("Requested quantity must be positive.");
  }

  const sellable = batches
    .filter((b) => b.quantityRemaining > 0 && b.expiryDate > todayYmd)
    .sort((a, b) => {
      if (a.expiryDate !== b.expiryDate) {
        return a.expiryDate.localeCompare(b.expiryDate);
      }
      const aTime = a.receivedAt ? new Date(a.receivedAt).getTime() : 0;
      const bTime = b.receivedAt ? new Date(b.receivedAt).getTime() : 0;
      return aTime - bTime;
    });

  const totalAvailable = sellable.reduce(
    (sum, b) => sum + b.quantityRemaining,
    0
  );

  if (totalAvailable < requiredQty) {
    throw new InsufficientStockError(productName, totalAvailable, requiredQty);
  }

  let remaining = requiredQty;
  const allocations: FefoAllocation[] = [];

  for (const batch of sellable) {
    if (remaining <= 0) break;
    const take = Math.min(batch.quantityRemaining, remaining);
    allocations.push({
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      expiryDate: batch.expiryDate,
      qtyDeducted: take,
      supplierCost: Number(batch.supplierCost),
    });
    remaining -= take;
  }

  return allocations;
}
