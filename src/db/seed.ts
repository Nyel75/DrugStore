import { eq } from "drizzle-orm";
import { getDb, getPool } from "./index";
import {
  auditLogs,
  inventoryBatches,
  productBarcodes,
  products,
  returnItems,
  returns,
  stockAdjustments,
  transactionItems,
  transactions,
  users,
} from "./schema";
import { hashSecret } from "../lib/auth";
import { computeCartTotals, round2 } from "../lib/pricing";
import { getManilaCompactDate, getManilaDateOffset } from "../lib/time";

interface SeedProductDef {
  genericName: string;
  brandName: string;
  dosage: string;
  form: string;
  category: string;
  baseUnit: string;
  sellingPrice: string;
  costPrice: string;
  isVatExemptEligible: boolean;
  isColdChain: boolean;
  reorderLevel: number;
  barcodes: Array<{
    barcode: string;
    label: string;
    unitMultiplier: number;
    unitPriceOverride?: string;
  }>;
  batches: Array<{
    batchNumber: string;
    supplierName: string;
    daysOffset: number;
    quantityInitial: number;
    quantityRemaining: number;
    supplierCost: string;
  }>;
}

const SEED_PRODUCTS: SeedProductDef[] = [
  {
    genericName: "Paracetamol",
    brandName: "Biogesic",
    dosage: "500mg",
    form: "Tablet",
    category: "Analgesic / Antipyretic",
    baseUnit: "tablet",
    sellingPrice: "5.50",
    costPrice: "3.20",
    isVatExemptEligible: true,
    isColdChain: false,
    reorderLevel: 100,
    barcodes: [
      { barcode: "4800016644801", label: "Piece (1 Tablet)", unitMultiplier: 1 },
      { barcode: "4800016644810", label: "Blister (10 Tablets)", unitMultiplier: 10 },
      { barcode: "4800016644899", label: "Box (100 Tablets)", unitMultiplier: 100 },
    ],
    batches: [
      {
        batchNumber: "BIO-2026-01A",
        supplierName: "Unilab Direct PH",
        daysOffset: 22,
        quantityInitial: 50,
        quantityRemaining: 14,
        supplierCost: "3.05",
      },
      {
        batchNumber: "BIO-2026-04B",
        supplierName: "Unilab Direct PH",
        daysOffset: 240,
        quantityInitial: 300,
        quantityRemaining: 260,
        supplierCost: "3.20",
      },
    ],
  },
  {
    genericName: "Phenylephrine HCl + Chlorphenamine + Paracetamol",
    brandName: "Neozep Forte",
    dosage: "10mg/2mg/500mg",
    form: "Tablet",
    category: "Cold & Flu",
    baseUnit: "tablet",
    sellingPrice: "8.00",
    costPrice: "4.90",
    isVatExemptEligible: true,
    isColdChain: false,
    reorderLevel: 80,
    barcodes: [
      { barcode: "4800016655101", label: "Piece (1 Tablet)", unitMultiplier: 1 },
      { barcode: "4800016655110", label: "Blister (10 Tablets)", unitMultiplier: 10 },
      { barcode: "4800016655199", label: "Box (100 Tablets)", unitMultiplier: 100 },
    ],
    batches: [
      {
        batchNumber: "NEO-2026-09",
        supplierName: "Unilab Direct PH",
        daysOffset: 52,
        quantityInitial: 100,
        quantityRemaining: 70,
        supplierCost: "4.80",
      },
      {
        batchNumber: "NEO-2026-11",
        supplierName: "Unilab Direct PH",
        daysOffset: 310,
        quantityInitial: 200,
        quantityRemaining: 200,
        supplierCost: "4.95",
      },
    ],
  },
  {
    genericName: "Losartan Potassium",
    brandName: "Lifezar",
    dosage: "50mg",
    form: "Tablet",
    category: "Maintenance / Antihypertensive",
    baseUnit: "tablet",
    sellingPrice: "18.50",
    costPrice: "11.20",
    isVatExemptEligible: true,
    isColdChain: false,
    reorderLevel: 60,
    barcodes: [
      { barcode: "4800888110011", label: "Piece (1 Tablet)", unitMultiplier: 1 },
      { barcode: "4800888110030", label: "Box (30 Tablets)", unitMultiplier: 30 },
    ],
    batches: [
      {
        batchNumber: "LIF-2026-02",
        supplierName: "Getz Pharma",
        daysOffset: 18,
        quantityInitial: 60,
        quantityRemaining: 28,
        supplierCost: "11.00",
      },
      {
        batchNumber: "LIF-2026-07",
        supplierName: "Getz Pharma",
        daysOffset: 280,
        quantityInitial: 180,
        quantityRemaining: 150,
        supplierCost: "11.30",
      },
    ],
  },
  {
    genericName: "Amlodipine Besilate",
    brandName: "Norvasc",
    dosage: "5mg",
    form: "Tablet",
    category: "Maintenance / Antihypertensive",
    baseUnit: "tablet",
    sellingPrice: "22.00",
    costPrice: "14.50",
    isVatExemptEligible: true,
    isColdChain: false,
    reorderLevel: 60,
    barcodes: [
      { barcode: "4800888220011", label: "Piece (1 Tablet)", unitMultiplier: 1 },
      { barcode: "4800888220030", label: "Box (30 Tablets)", unitMultiplier: 30 },
    ],
    batches: [
      {
        batchNumber: "NOR-2026-03",
        supplierName: "Zuellig Pharma",
        daysOffset: 78,
        quantityInitial: 90,
        quantityRemaining: 42,
        supplierCost: "14.50",
      },
    ],
  },
  {
    genericName: "Metformin HCl",
    brandName: "Glucophage",
    dosage: "500mg",
    form: "Tablet",
    category: "Maintenance / Antidiabetic",
    baseUnit: "tablet",
    sellingPrice: "14.00",
    costPrice: "8.40",
    isVatExemptEligible: true,
    isColdChain: false,
    reorderLevel: 90,
    barcodes: [
      { barcode: "4800888330011", label: "Piece (1 Tablet)", unitMultiplier: 1 },
      { barcode: "4800888330100", label: "Box (100 Tablets)", unitMultiplier: 100 },
    ],
    batches: [
      {
        batchNumber: "GLU-2026-05",
        supplierName: "Merck Healthcare PH",
        daysOffset: 195,
        quantityInitial: 200,
        quantityRemaining: 165,
        supplierCost: "8.40",
      },
    ],
  },
  {
    genericName: "Amoxicillin Trihydrate",
    brandName: "Amoxil",
    dosage: "500mg",
    form: "Capsule",
    category: "Antibiotic (Rx)",
    baseUnit: "capsule",
    sellingPrice: "16.00",
    costPrice: "9.80",
    isVatExemptEligible: true,
    isColdChain: false,
    reorderLevel: 60,
    barcodes: [
      { barcode: "4800888440011", label: "Piece (1 Capsule)", unitMultiplier: 1 },
      { barcode: "4800888440010", label: "Blister (10 Capsules)", unitMultiplier: 10 },
      { barcode: "4800888440100", label: "Box (100 Capsules)", unitMultiplier: 100 },
    ],
    batches: [
      {
        batchNumber: "AMX-2025-EXP",
        supplierName: "Metro Drug Distributors",
        daysOffset: -14,
        quantityInitial: 40,
        quantityRemaining: 15,
        supplierCost: "9.50",
      },
      {
        batchNumber: "AMX-2026-08",
        supplierName: "Metro Drug Distributors",
        daysOffset: 210,
        quantityInitial: 150,
        quantityRemaining: 120,
        supplierCost: "9.80",
      },
    ],
  },
  {
    genericName: "Cetirizine Dihydrochloride",
    brandName: "Alnix",
    dosage: "10mg",
    form: "Tablet",
    category: "Antihistamine",
    baseUnit: "tablet",
    sellingPrice: "26.00",
    costPrice: "16.50",
    isVatExemptEligible: true,
    isColdChain: false,
    reorderLevel: 40,
    barcodes: [
      { barcode: "4800888550011", label: "Piece (1 Tablet)", unitMultiplier: 1 },
      { barcode: "4800888550010", label: "Blister (10 Tablets)", unitMultiplier: 10 },
    ],
    batches: [
      {
        batchNumber: "ALN-2026-06",
        supplierName: "Unilab Direct PH",
        daysOffset: 44,
        quantityInitial: 50,
        quantityRemaining: 25,
        supplierCost: "16.50",
      },
    ],
  },
  {
    genericName: "Omeprazole",
    brandName: "Omepron",
    dosage: "20mg",
    form: "Capsule",
    category: "Gastrointestinal",
    baseUnit: "capsule",
    sellingPrice: "24.00",
    costPrice: "14.20",
    isVatExemptEligible: true,
    isColdChain: false,
    reorderLevel: 40,
    barcodes: [
      { barcode: "4800888660011", label: "Piece (1 Capsule)", unitMultiplier: 1 },
      { barcode: "4800888660010", label: "Blister (10 Capsules)", unitMultiplier: 10 },
    ],
    batches: [
      {
        batchNumber: "OME-2026-04",
        supplierName: "Unilab Direct PH",
        daysOffset: 160,
        quantityInitial: 80,
        quantityRemaining: 18,
        supplierCost: "14.20",
      },
    ],
  },
  {
    genericName: "Salbutamol Sulfate",
    brandName: "Ventolin Nebule",
    dosage: "2.5mg/2.5mL",
    form: "Nebule",
    category: "Respiratory (Rx)",
    baseUnit: "nebule",
    sellingPrice: "38.00",
    costPrice: "24.00",
    isVatExemptEligible: true,
    isColdChain: false,
    reorderLevel: 30,
    barcodes: [
      { barcode: "4800888770011", label: "Piece (1 Nebule)", unitMultiplier: 1 },
      { barcode: "4800888770020", label: "Box (20 Nebules)", unitMultiplier: 20 },
    ],
    batches: [
      {
        batchNumber: "VEN-2026-01",
        supplierName: "GSK Philippines",
        daysOffset: 120,
        quantityInitial: 40,
        quantityRemaining: 0,
        supplierCost: "24.00",
      },
    ],
  },
  {
    genericName: "Insulin Glargine",
    brandName: "Lantus SoloStar",
    dosage: "100 IU/mL (3mL)",
    form: "Pre-filled Pen",
    category: "Endocrine / Cold-Chain (Rx)",
    baseUnit: "pen",
    sellingPrice: "780.00",
    costPrice: "590.00",
    isVatExemptEligible: true,
    isColdChain: true,
    reorderLevel: 5,
    barcodes: [
      { barcode: "4800888880011", label: "Piece (1 Pen)", unitMultiplier: 1 },
      { barcode: "4800888880005", label: "Box (5 Pens)", unitMultiplier: 5 },
    ],
    batches: [
      {
        batchNumber: "LAN-2026-CC",
        supplierName: "Zuellig Cold Chain",
        daysOffset: 84,
        quantityInitial: 10,
        quantityRemaining: 6,
        supplierCost: "590.00",
      },
    ],
  },
  {
    genericName: "Aluminum Hydroxide + Magnesium Hydroxide + Simeticone",
    brandName: "Kremil-S",
    dosage: "178mg/233mg/30mg",
    form: "Tablet",
    category: "Antacid",
    baseUnit: "tablet",
    sellingPrice: "9.50",
    costPrice: "5.80",
    isVatExemptEligible: true,
    isColdChain: false,
    reorderLevel: 60,
    barcodes: [
      { barcode: "4800888990011", label: "Piece (1 Tablet)", unitMultiplier: 1 },
      { barcode: "4800888990010", label: "Blister (10 Tablets)", unitMultiplier: 10 },
    ],
    batches: [
      {
        batchNumber: "KRM-2026-10",
        supplierName: "Unilab Direct PH",
        daysOffset: 340,
        quantityInitial: 150,
        quantityRemaining: 130,
        supplierCost: "5.80",
      },
    ],
  },
  {
    genericName: "Multivitamins + Minerals",
    brandName: "Enervon-C",
    dosage: "500mg",
    form: "Tablet",
    category: "Vitamins & Supplements",
    baseUnit: "tablet",
    sellingPrice: "10.00",
    costPrice: "6.40",
    isVatExemptEligible: false,
    isColdChain: false,
    reorderLevel: 80,
    barcodes: [
      { barcode: "4800016700011", label: "Piece (1 Tablet)", unitMultiplier: 1 },
      { barcode: "4800016700030", label: "Box (30 Tablets)", unitMultiplier: 30 },
    ],
    batches: [
      {
        batchNumber: "ENV-2026-08",
        supplierName: "Unilab Direct PH",
        daysOffset: 270,
        quantityInitial: 210,
        quantityRemaining: 185,
        supplierCost: "6.40",
      },
    ],
  },
  {
    genericName: "Isopropyl Alcohol 70%",
    brandName: "Green Cross Alcohol",
    dosage: "500mL",
    form: "Bottle",
    category: "Antiseptic / Toiletries",
    baseUnit: "bottle",
    sellingPrice: "92.00",
    costPrice: "62.00",
    isVatExemptEligible: false,
    isColdChain: false,
    reorderLevel: 20,
    barcodes: [
      { barcode: "4800049001011", label: "Piece (500mL Bottle)", unitMultiplier: 1 },
    ],
    batches: [
      {
        batchNumber: "GCA-2026-12",
        supplierName: "Green Cross Inc.",
        daysOffset: 420,
        quantityInitial: 48,
        quantityRemaining: 36,
        supplierCost: "62.00",
      },
    ],
  },
  {
    genericName: "Gentle Skin Cleanser",
    brandName: "Cetaphil",
    dosage: "250mL",
    form: "Bottle",
    category: "Cosmetics & Skin Care",
    baseUnit: "bottle",
    sellingPrice: "448.00",
    costPrice: "320.00",
    isVatExemptEligible: false,
    isColdChain: false,
    reorderLevel: 8,
    barcodes: [
      { barcode: "3499320005511", label: "Piece (250mL Bottle)", unitMultiplier: 1 },
    ],
    batches: [
      {
        batchNumber: "CET-2026-05",
        supplierName: "Galderma PH",
        daysOffset: 300,
        quantityInitial: 16,
        quantityRemaining: 11,
        supplierCost: "320.00",
      },
    ],
  },
];

async function seed() {
  const db = getDb();

  // 1. Users (idempotent by username)
  const staffDefs = [
    {
      fullName: "Dr. King Santos",
      username: "admin",
      email: "admin@kingdrugstore.ph",
      role: "ADMIN" as const,
      passwordHash: hashSecret("admin123"),
      pinHash: hashSecret("1234"),
    },
    {
      fullName: "RPh. Maria Clara Reyes",
      username: "pharmacist",
      email: "pharmacist@kingdrugstore.ph",
      role: "PHARMACIST" as const,
      passwordHash: hashSecret("pharma123"),
      pinHash: hashSecret("5678"),
    },
    {
      fullName: "Juan Dela Cruz",
      username: "cashier",
      email: "cashier@kingdrugstore.ph",
      role: "CASHIER" as const,
      passwordHash: hashSecret("cashier123"),
      pinHash: null,
    },
  ];

  const userMap = new Map<string, string>();
  for (const s of staffDefs) {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.username, s.username))
      .limit(1);

    if (existing[0]) {
      userMap.set(s.username, existing[0].id);
    } else {
      const [inserted] = await db.insert(users).values(s).returning();
      userMap.set(s.username, inserted.id);
    }
  }

  const adminId = userMap.get("admin")!;
  const pharmacistId = userMap.get("pharmacist")!;
  const cashierId = userMap.get("cashier")!;

  // 2. Products, Barcodes & Batches (idempotent by brandName + dosage)
  const productRecordMap = new Map<
    string,
    {
      productId: string;
      sellingPrice: number;
      isVatExemptEligible: boolean;
      primaryBatchId: string;
      primaryBatchCost: number;
      primaryBarcode: string;
      primaryUnitLabel: string;
    }
  >();

  for (const def of SEED_PRODUCTS) {
    const existingProds = await db
      .select()
      .from(products)
      .where(eq(products.brandName, def.brandName));
    let product = existingProds.find((p) => p.dosage === def.dosage);

    if (!product) {
      const [created] = await db
        .insert(products)
        .values({
          genericName: def.genericName,
          brandName: def.brandName,
          dosage: def.dosage,
          form: def.form,
          category: def.category,
          baseUnit: def.baseUnit,
          sellingPrice: def.sellingPrice,
          costPrice: def.costPrice,
          isVatExemptEligible: def.isVatExemptEligible,
          isColdChain: def.isColdChain,
          reorderLevel: def.reorderLevel,
        })
        .returning();
      product = created;

      for (const b of def.barcodes) {
        await db.insert(productBarcodes).values({
          productId: product.id,
          barcode: b.barcode,
          label: b.label,
          unitMultiplier: b.unitMultiplier,
          unitPriceOverride: b.unitPriceOverride ?? null,
        });
      }

      const createdBatches: Array<{ id: string; cost: number }> = [];
      for (const batch of def.batches) {
        const [bRow] = await db
          .insert(inventoryBatches)
          .values({
            productId: product.id,
            batchNumber: batch.batchNumber,
            supplierName: batch.supplierName,
            expiryDate: getManilaDateOffset(batch.daysOffset),
            quantityInitial: batch.quantityInitial,
            quantityRemaining: batch.quantityRemaining,
            supplierCost: batch.supplierCost,
            receivedByUserId: pharmacistId,
          })
          .returning();

        await db.insert(stockAdjustments).values({
          productId: product.id,
          batchId: bRow.id,
          userId: pharmacistId,
          adjustmentType: "STOCK_IN",
          quantityDelta: batch.quantityInitial,
          notes: `Initial delivery (${batch.supplierName})`,
        });

        if (batch.daysOffset > 0) {
          createdBatches.push({
            id: bRow.id,
            cost: Number(batch.supplierCost),
          });
        }
      }

      if (createdBatches.length > 0) {
        productRecordMap.set(def.brandName, {
          productId: product.id,
          sellingPrice: Number(def.sellingPrice),
          isVatExemptEligible: def.isVatExemptEligible,
          primaryBatchId: createdBatches[0].id,
          primaryBatchCost: createdBatches[0].cost,
          primaryBarcode: def.barcodes[0].barcode,
          primaryUnitLabel: def.barcodes[0].label,
        });
      }
    } else {
      const batches = await db
        .select()
        .from(inventoryBatches)
        .where(eq(inventoryBatches.productId, product.id));
      const barcodes = await db
        .select()
        .from(productBarcodes)
        .where(eq(productBarcodes.productId, product.id));
      if (batches[0] && barcodes[0]) {
        productRecordMap.set(def.brandName, {
          productId: product.id,
          sellingPrice: Number(product.sellingPrice),
          isVatExemptEligible: product.isVatExemptEligible,
          primaryBatchId: batches[batches.length - 1].id,
          primaryBatchCost: Number(batches[batches.length - 1].supplierCost),
          primaryBarcode: barcodes[0].barcode,
          primaryUnitLabel: barcodes[0].label,
        });
      }
    }
  }

  // 3. Seed historical + today transactions if none exist yet
  const existingTxns = await db.select({ id: transactions.id }).from(transactions).limit(1);
  if (existingTxns.length === 0) {
    const sampleSpecs: Array<{
      daysAgo: number;
      seq: number;
      paymentMethod: "CASH" | "GCASH" | "MAYA" | "BANK_TRANSFER";
      paymentReference?: string;
      isScPwd: boolean;
      scPwdName?: string;
      scPwdId?: string;
      scPwdType?: string;
      items: Array<{ brand: string; qty: number }>;
      createReturn?: boolean;
    }> = [
      {
        daysAgo: 9,
        seq: 1,
        paymentMethod: "CASH",
        isScPwd: false,
        items: [
          { brand: "Biogesic", qty: 10 },
          { brand: "Green Cross Alcohol", qty: 1 },
        ],
      },
      {
        daysAgo: 8,
        seq: 1,
        paymentMethod: "GCASH",
        paymentReference: "GC-99284102",
        isScPwd: true,
        scPwdName: "Remedios Bautista",
        scPwdId: "OSCA-MNL-2021-4412",
        scPwdType: "SC",
        items: [
          { brand: "Lifezar", qty: 10 },
          { brand: "Cetaphil", qty: 1 },
        ],
      },
      {
        daysAgo: 6,
        seq: 1,
        paymentMethod: "CASH",
        isScPwd: false,
        items: [
          { brand: "Neozep Forte", qty: 10 },
          { brand: "Enervon-C", qty: 10 },
        ],
        createReturn: true,
      },
      {
        daysAgo: 4,
        seq: 1,
        paymentMethod: "MAYA",
        paymentReference: "MY-77102914",
        isScPwd: false,
        items: [
          { brand: "Amoxil", qty: 21 },
          { brand: "Kremil-S", qty: 6 },
        ],
      },
      {
        daysAgo: 2,
        seq: 1,
        paymentMethod: "CASH",
        isScPwd: true,
        scPwdName: "Ernesto Villanueva",
        scPwdId: "PWD-QC-881209",
        scPwdType: "PWD",
        items: [
          { brand: "Glucophage", qty: 30 },
          { brand: "Lantus SoloStar", qty: 1 },
        ],
      },
      {
        daysAgo: 1,
        seq: 1,
        paymentMethod: "GCASH",
        paymentReference: "GC-55410293",
        isScPwd: false,
        items: [
          { brand: "Alnix", qty: 10 },
          { brand: "Biogesic", qty: 20 },
        ],
      },
      {
        daysAgo: 0,
        seq: 1,
        paymentMethod: "CASH",
        isScPwd: false,
        items: [
          { brand: "Biogesic", qty: 10 },
          { brand: "Neozep Forte", qty: 5 },
        ],
      },
      {
        daysAgo: 0,
        seq: 2,
        paymentMethod: "GCASH",
        paymentReference: "GC-11829304",
        isScPwd: true,
        scPwdName: "Teresita Mendoza",
        scPwdId: "OSCA-QC-2019-1182",
        scPwdType: "SC",
        items: [
          { brand: "Norvasc", qty: 15 },
          { brand: "Green Cross Alcohol", qty: 1 },
        ],
      },
    ];

    for (const spec of sampleSpecs) {
      const dateObj = new Date(Date.now() - spec.daysAgo * 24 * 60 * 60 * 1000);
      const refCode = `TXN-${getManilaCompactDate(dateObj)}-${String(spec.seq).padStart(3, "0")}`;

      const resolvedItems = spec.items
        .map((it) => {
          const info = productRecordMap.get(it.brand);
          if (!info) return null;
          return { ...info, brand: it.brand, qty: it.qty };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const totals = computeCartTotals(
        resolvedItems.map((it) => ({
          unitPrice: it.sellingPrice,
          qtyBaseUnits: it.qty,
          isVatExemptEligible: it.isVatExemptEligible,
        })),
        spec.isScPwd
      );

      const totalCost = round2(
        resolvedItems.reduce((sum, it) => sum + it.primaryBatchCost * it.qty, 0)
      );

      const cashTendered =
        spec.paymentMethod === "CASH"
          ? Math.ceil(totals.netAmount / 100) * 100
          : null;
      const changeDue =
        cashTendered !== null ? round2(cashTendered - totals.netAmount) : null;

      const [txn] = await db
        .insert(transactions)
        .values({
          refCode,
          cashierId,
          status: spec.createReturn ? "PARTIALLY_RETURNED" : "COMPLETED",
          grossAmount: totals.grossAmount.toFixed(2),
          vatableSales: totals.vatableSales.toFixed(2),
          vatAmount: totals.vatAmount.toFixed(2),
          vatExemptSales: totals.vatExemptSales.toFixed(2),
          lessVatAmount: totals.lessVatAmount.toFixed(2),
          discountAmount: totals.discountAmount.toFixed(2),
          netAmount: totals.netAmount.toFixed(2),
          totalCost: totalCost.toFixed(2),
          paymentMethod: spec.paymentMethod,
          cashTendered: cashTendered !== null ? cashTendered.toFixed(2) : null,
          changeDue: changeDue !== null ? changeDue.toFixed(2) : null,
          paymentReference: spec.paymentReference ?? null,
          isScPwd: spec.isScPwd,
          scPwdName: spec.scPwdName ?? null,
          scPwdId: spec.scPwdId ?? null,
          scPwdType: spec.scPwdType ?? null,
          prescriptionNote: spec.isScPwd ? "OSCA/PWD Booklet Verified" : null,
          createdAt: dateObj,
        })
        .returning();

      const insertedItems = [];
      for (let i = 0; i < resolvedItems.length; i++) {
        const it = resolvedItems[i];
        const line = totals.lines[i];
        const [itemRow] = await db
          .insert(transactionItems)
          .values({
            transactionId: txn.id,
            productId: it.productId,
            batchId: it.primaryBatchId,
            barcodeScanned: it.primaryBarcode,
            unitLabel: it.primaryUnitLabel,
            unitMultiplier: 1,
            qtyUnitsSold: it.qty,
            qtyDeducted: it.qty,
            unitPrice: it.sellingPrice.toFixed(2),
            batchCost: it.primaryBatchCost.toFixed(2),
            grossSubtotal: line.grossSubtotal.toFixed(2),
            isVatExemptApplied: line.isVatExemptApplied,
            lessVat: line.lessVat.toFixed(2),
            discountAmount: line.discountAmount.toFixed(2),
            subtotal: line.netSubtotal.toFixed(2),
            qtyReturned: spec.createReturn && i === 0 ? 2 : 0,
          })
          .returning();
        insertedItems.push(itemRow);
      }

      if (spec.isScPwd) {
        await db.insert(auditLogs).values({
          actorUserId: cashierId,
          action: "SC_PWD_DISCOUNT_APPLIED",
          entityType: "transaction",
          entityId: txn.id,
          summary: `SC/PWD (${spec.scPwdType}) discount applied on ${refCode} for ${spec.scPwdName} (${spec.scPwdId})`,
          createdAt: dateObj,
        });
      }

      if (spec.createReturn && insertedItems[0]) {
        const refundAmt = round2(Number(insertedItems[0].unitPrice) * 2);
        const [retRow] = await db
          .insert(returns)
          .values({
            returnRefCode: `RET-${getManilaCompactDate(dateObj)}-001`,
            originalTransactionId: txn.id,
            processedByUserId: cashierId,
            approvedByPharmacistId: pharmacistId,
            type: "REFUND",
            restocked: false,
            reason: "Opened blister pack — quarantined per safety protocol",
            returnedAmount: refundAmt.toFixed(2),
            exchangeAmount: "0.00",
            amountAdjusted: (-refundAmt).toFixed(2),
            paymentMethod: "CASH",
            createdAt: dateObj,
          })
          .returning();

        await db.insert(returnItems).values({
          returnId: retRow.id,
          originalTransactionItemId: insertedItems[0].id,
          productId: insertedItems[0].productId,
          batchId: insertedItems[0].batchId,
          direction: "RETURNED",
          qtyBaseUnits: 2,
          unitPrice: insertedItems[0].unitPrice,
          lineAmount: refundAmt.toFixed(2),
        });

        await db.insert(auditLogs).values({
          actorUserId: cashierId,
          approvedByUserId: pharmacistId,
          action: "RETURN_REFUND",
          entityType: "return",
          entityId: retRow.id,
          summary: `Cash refund ₱${refundAmt.toFixed(2)} on ${refCode} (Quarantined)`,
          createdAt: dateObj,
        });
      }
    }

    await db.insert(auditLogs).values({
      actorUserId: adminId,
      action: "SYSTEM_SEEDED",
      entityType: "system",
      summary: "Initial pharmacy catalog, FEFO batches, and sample transactions seeded",
    });
  }

  console.log("Seed completed cleanly:", {
    staffCount: staffDefs.length,
    catalogCount: SEED_PRODUCTS.length,
  });
}

seed()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await getPool().end();
  });
