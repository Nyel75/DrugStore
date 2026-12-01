import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  numeric,
  boolean,
  date,
  timestamp,
  jsonb,
  index,
} from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", [
  "ADMIN",
  "PHARMACIST",
  "CASHIER",
]);

export const adjustmentTypeEnum = pgEnum("adjustment_type", [
  "STOCK_IN",
  "DAMAGED",
  "EXPIRED",
  "COUNT_CORRECTION",
  "RETURN_RESTOCK",
  "RETURN_QUARANTINE",
]);

export const transactionStatusEnum = pgEnum("transaction_status", [
  "COMPLETED",
  "VOIDED",
  "PARTIALLY_RETURNED",
  "RETURNED",
]);

export const paymentMethodEnum = pgEnum("payment_method", [
  "CASH",
  "GCASH",
  "MAYA",
  "BANK_TRANSFER",
]);

export const returnTypeEnum = pgEnum("return_type", ["REFUND", "EXCHANGE"]);

export const returnItemDirectionEnum = pgEnum("return_item_direction", [
  "RETURNED",
  "EXCHANGE_OUT",
]);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  fullName: text("full_name").notNull(),
  username: text("username").notNull().unique(),
  email: text("email").notNull().unique(),
  role: userRoleEnum("role").notNull(),
  passwordHash: text("password_hash").notNull(),
  pinHash: text("pin_hash"),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("sessions_user_idx").on(table.userId)]
);

export const products = pgTable("products", {
  id: uuid("id").defaultRandom().primaryKey(),
  genericName: text("generic_name").notNull(),
  brandName: text("brand_name").notNull(),
  dosage: text("dosage").notNull(),
  form: text("form").notNull(),
  category: text("category").notNull(),
  baseUnit: text("base_unit").notNull(),
  sellingPrice: numeric("selling_price", { precision: 12, scale: 2 }).notNull(),
  costPrice: numeric("cost_price", { precision: 12, scale: 2 }).notNull(),
  isVatExemptEligible: boolean("is_vat_exempt_eligible")
    .default(false)
    .notNull(),
  isColdChain: boolean("is_cold_chain").default(false).notNull(),
  reorderLevel: integer("reorder_level").default(30).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const productBarcodes = pgTable(
  "product_barcodes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    barcode: text("barcode").notNull().unique(),
    label: text("label").notNull(),
    unitMultiplier: integer("unit_multiplier").default(1).notNull(),
    unitPriceOverride: numeric("unit_price_override", {
      precision: 12,
      scale: 2,
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("product_barcodes_product_idx").on(table.productId)]
);

export const inventoryBatches = pgTable(
  "inventory_batches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    batchNumber: text("batch_number").notNull(),
    supplierName: text("supplier_name"),
    expiryDate: date("expiry_date", { mode: "string" }).notNull(),
    quantityInitial: integer("quantity_initial").notNull(),
    quantityRemaining: integer("quantity_remaining").notNull(),
    supplierCost: numeric("supplier_cost", { precision: 12, scale: 2 }).notNull(),
    receivedByUserId: uuid("received_by_user_id").references(() => users.id),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("inventory_batches_fefo_idx").on(table.productId, table.expiryDate),
  ]
);

export const stockAdjustments = pgTable(
  "stock_adjustments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => inventoryBatches.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    adjustmentType: adjustmentTypeEnum("adjustment_type").notNull(),
    quantityDelta: integer("quantity_delta").notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("stock_adjustments_product_idx").on(table.productId, table.createdAt),
  ]
);

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    refCode: text("ref_code").notNull().unique(),
    cashierId: uuid("cashier_id")
      .notNull()
      .references(() => users.id),
    status: transactionStatusEnum("status").default("COMPLETED").notNull(),
    grossAmount: numeric("gross_amount", { precision: 12, scale: 2 }).notNull(),
    vatableSales: numeric("vatable_sales", { precision: 12, scale: 2 }).notNull(),
    vatAmount: numeric("vat_amount", { precision: 12, scale: 2 }).notNull(),
    vatExemptSales: numeric("vat_exempt_sales", {
      precision: 12,
      scale: 2,
    }).notNull(),
    lessVatAmount: numeric("less_vat_amount", {
      precision: 12,
      scale: 2,
    }).notNull(),
    discountAmount: numeric("discount_amount", {
      precision: 12,
      scale: 2,
    }).notNull(),
    netAmount: numeric("net_amount", { precision: 12, scale: 2 }).notNull(),
    totalCost: numeric("total_cost", { precision: 12, scale: 2 }).notNull(),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    cashTendered: numeric("cash_tendered", { precision: 12, scale: 2 }),
    changeDue: numeric("change_due", { precision: 12, scale: 2 }),
    paymentReference: text("payment_reference"),
    isScPwd: boolean("is_sc_pwd").default(false).notNull(),
    scPwdName: text("sc_pwd_name"),
    scPwdId: text("sc_pwd_id"),
    scPwdType: text("sc_pwd_type"),
    prescriptionNote: text("prescription_note"),
    voidedByUserId: uuid("voided_by_user_id").references(() => users.id),
    voidReason: text("void_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("transactions_created_idx").on(table.createdAt)]
);

export const transactionItems = pgTable(
  "transaction_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => inventoryBatches.id),
    barcodeScanned: text("barcode_scanned"),
    unitLabel: text("unit_label").notNull(),
    unitMultiplier: integer("unit_multiplier").default(1).notNull(),
    qtyUnitsSold: integer("qty_units_sold").notNull(),
    qtyDeducted: integer("qty_deducted").notNull(),
    unitPrice: numeric("unit_price", { precision: 12, scale: 2 }).notNull(),
    batchCost: numeric("batch_cost", { precision: 12, scale: 2 }).notNull(),
    grossSubtotal: numeric("gross_subtotal", {
      precision: 12,
      scale: 2,
    }).notNull(),
    isVatExemptApplied: boolean("is_vat_exempt_applied")
      .default(false)
      .notNull(),
    lessVat: numeric("less_vat", { precision: 12, scale: 2 })
      .default("0.00")
      .notNull(),
    discountAmount: numeric("discount_amount", { precision: 12, scale: 2 })
      .default("0.00")
      .notNull(),
    subtotal: numeric("subtotal", { precision: 12, scale: 2 }).notNull(),
    qtyReturned: integer("qty_returned").default(0).notNull(),
  },
  (table) => [
    index("transaction_items_txn_idx").on(table.transactionId),
    index("transaction_items_product_idx").on(table.productId),
  ]
);

export const returns = pgTable(
  "returns",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    returnRefCode: text("return_ref_code").notNull().unique(),
    originalTransactionId: uuid("original_transaction_id")
      .notNull()
      .references(() => transactions.id),
    processedByUserId: uuid("processed_by_user_id")
      .notNull()
      .references(() => users.id),
    approvedByPharmacistId: uuid("approved_by_pharmacist_id")
      .notNull()
      .references(() => users.id),
    type: returnTypeEnum("type").notNull(),
    restocked: boolean("restocked").notNull(),
    reason: text("reason").notNull(),
    returnedAmount: numeric("returned_amount", {
      precision: 12,
      scale: 2,
    }).notNull(),
    exchangeAmount: numeric("exchange_amount", { precision: 12, scale: 2 })
      .default("0.00")
      .notNull(),
    amountAdjusted: numeric("amount_adjusted", {
      precision: 12,
      scale: 2,
    }).notNull(),
    paymentMethod: paymentMethodEnum("payment_method")
      .default("CASH")
      .notNull(),
    paymentReference: text("payment_reference"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("returns_txn_idx").on(table.originalTransactionId)]
);

export const returnItems = pgTable("return_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  returnId: uuid("return_id")
    .notNull()
    .references(() => returns.id, { onDelete: "cascade" }),
  originalTransactionItemId: uuid("original_transaction_item_id").references(
    () => transactionItems.id
  ),
  productId: uuid("product_id")
    .notNull()
    .references(() => products.id),
  batchId: uuid("batch_id")
    .notNull()
    .references(() => inventoryBatches.id),
  direction: returnItemDirectionEnum("direction").notNull(),
  qtyBaseUnits: integer("qty_base_units").notNull(),
  unitPrice: numeric("unit_price", { precision: 12, scale: 2 }).notNull(),
  lineAmount: numeric("line_amount", { precision: 12, scale: 2 }).notNull(),
});

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorUserId: uuid("actor_user_id").references(() => users.id),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    summary: text("summary").notNull(),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("audit_logs_created_idx").on(table.createdAt)]
);
