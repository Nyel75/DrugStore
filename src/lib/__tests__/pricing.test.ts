import test from "node:test";
import assert from "node:assert/strict";
import {
  computeLinePricing,
  computeCartTotals,
  allocateFefoBatches,
  InsufficientStockError,
} from "../pricing";

test("SC/PWD eligible medicine removes 12% VAT and applies 20% discount", () => {
  const result = computeLinePricing({
    unitPrice: 112,
    qtyBaseUnits: 1,
    isVatExemptEligible: true,
    isScPwd: true,
  });

  assert.equal(result.grossSubtotal, 112);
  assert.equal(result.vatExemptSales, 100);
  assert.equal(result.lessVat, 12);
  assert.equal(result.discountAmount, 20);
  assert.equal(result.netSubtotal, 80);
  assert.equal(result.vatableSales, 0);
  assert.equal(result.vatAmount, 0);
  assert.equal(result.isVatExemptApplied, true);
});

test("Mixed basket under SC/PWD applies discount ONLY to eligible medicine", () => {
  const totals = computeCartTotals(
    [
      // Eligible medicine: 10 tablets @ ₱11.20 = ₱112.00 -> Net ₱80.00
      { unitPrice: 11.2, qtyBaseUnits: 10, isVatExemptEligible: true },
      // Non-eligible toiletries: 1 bottle @ ₱224.00 -> stays ₱224.00 (VATable ₱200, VAT ₱24)
      { unitPrice: 224, qtyBaseUnits: 1, isVatExemptEligible: false },
    ],
    true
  );

  assert.equal(totals.grossAmount, 336);
  assert.equal(totals.vatExemptSales, 100);
  assert.equal(totals.lessVatAmount, 12);
  assert.equal(totals.netOfVat, 324);
  assert.equal(totals.discountAmount, 20);
  assert.equal(totals.vatableSales, 200);
  assert.equal(totals.vatAmount, 24);
  assert.equal(totals.netAmount, 304);
});

test("Regular non-SC/PWD sale retains standard 12% VAT breakdown and 0 discount", () => {
  const totals = computeCartTotals(
    [{ unitPrice: 56, qtyBaseUnits: 2, isVatExemptEligible: true }],
    false
  );

  assert.equal(totals.grossAmount, 112);
  assert.equal(totals.vatableSales, 100);
  assert.equal(totals.vatAmount, 12);
  assert.equal(totals.lessVatAmount, 0);
  assert.equal(totals.discountAmount, 0);
  assert.equal(totals.netAmount, 112);
});

test("FEFO allocation skips expired batches and splits across soonest-expiring batches", () => {
  const allocations = allocateFefoBatches(
    [
      {
        id: "b-expired",
        batchNumber: "LOT-EXP",
        expiryDate: "2026-11-30",
        quantityRemaining: 50,
        supplierCost: "3.00",
      },
      {
        id: "b-later",
        batchNumber: "LOT-LATER",
        expiryDate: "2027-06-01",
        quantityRemaining: 100,
        supplierCost: "3.20",
      },
      {
        id: "b-soon",
        batchNumber: "LOT-SOON",
        expiryDate: "2027-01-10",
        quantityRemaining: 12,
        supplierCost: "3.10",
      },
    ],
    20,
    "2026-12-01",
    "Biogesic 500mg"
  );

  assert.deepEqual(allocations, [
    {
      batchId: "b-soon",
      batchNumber: "LOT-SOON",
      expiryDate: "2027-01-10",
      qtyDeducted: 12,
      supplierCost: 3.1,
    },
    {
      batchId: "b-later",
      batchNumber: "LOT-LATER",
      expiryDate: "2027-06-01",
      qtyDeducted: 8,
      supplierCost: 3.2,
    },
  ]);
});

test("FEFO allocation throws InsufficientStockError when sellable stock is short", () => {
  assert.throws(
    () =>
      allocateFefoBatches(
        [
          {
            id: "b-expired",
            batchNumber: "LOT-EXP",
            expiryDate: "2026-12-01",
            quantityRemaining: 50,
            supplierCost: "3.00",
          },
          {
            id: "b-valid",
            batchNumber: "LOT-OK",
            expiryDate: "2027-03-01",
            quantityRemaining: 5,
            supplierCost: "3.00",
          },
        ],
        10,
        "2026-12-01",
        "Amoxicillin 500mg"
      ),
    (err: unknown) =>
      err instanceof InsufficientStockError &&
      err.availableQty === 5 &&
      err.requestedQty === 10
  );
});
