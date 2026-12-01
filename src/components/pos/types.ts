export interface BarcodeOption {
  id: string;
  barcode: string;
  label: string;
  unitMultiplier: number;
  unitPriceOverride: number | null;
}

export interface LookupProduct {
  id: string;
  genericName: string;
  brandName: string;
  dosage: string;
  form: string;
  category: string;
  baseUnit: string;
  sellingPrice: number;
  costPrice: number;
  isVatExemptEligible: boolean;
  isColdChain: boolean;
  reorderLevel: number;
  sellableQty: number;
  nearestExpiry: string | null;
  barcodes: BarcodeOption[];
}

export interface CartItem {
  key: string; // productId + unitMultiplier
  productId: string;
  brandName: string;
  genericName: string;
  dosage: string;
  baseUnit: string;
  barcodeScanned: string | null;
  unitLabel: string;
  unitMultiplier: number;
  qtyUnits: number;
  baseUnitPrice: number;
  isVatExemptEligible: boolean;
  isColdChain: boolean;
  sellableQty: number;
}

export interface ScPwdMetadata {
  enabled: boolean;
  customerName: string;
  idNumber: string;
  type: "SC" | "PWD";
  prescriptionNote: string;
}

export interface ReceiptItemSlice {
  productId: string;
  brandName: string;
  genericName: string;
  dosage: string;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  unitLabel: string;
  unitMultiplier: number;
  qtyUnitsSold: number;
  qtyDeducted: number;
  unitPrice: number;
  grossSubtotal: number;
  isVatExemptApplied: boolean;
  lessVat: number;
  discountAmount: number;
  subtotal: number;
}

export interface ReceiptData {
  id: string;
  refCode: string;
  createdAt: string;
  cashierName: string;
  paymentMethod: "CASH" | "GCASH" | "MAYA" | "BANK_TRANSFER";
  paymentReference: string | null;
  cashTendered: number | null;
  changeDue: number | null;
  isScPwd: boolean;
  scPwdName: string | null;
  scPwdId: string | null;
  scPwdType: string | null;
  prescriptionNote: string | null;
  grossAmount: number;
  vatableSales: number;
  vatAmount: number;
  vatExemptSales: number;
  lessVatAmount: number;
  netOfVat: number;
  discountAmount: number;
  netAmount: number;
  items: ReceiptItemSlice[];
}
