import fs from "node:fs";
import path from "node:path";
import { getPool } from "./index";
import { formatManilaDateTime, getManilaCompactDate } from "../lib/time";

const BACKUP_TABLES = [
  "users",
  "products",
  "product_barcodes",
  "inventory_batches",
  "stock_adjustments",
  "transactions",
  "transaction_items",
  "returns",
  "return_items",
  "audit_logs",
] as const;

const SCHEMA_DDL = `
-- Enums
DO $$ BEGIN CREATE TYPE "user_role" AS ENUM ('ADMIN', 'PHARMACIST', 'CASHIER'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "adjustment_type" AS ENUM ('STOCK_IN', 'DAMAGED', 'EXPIRED', 'COUNT_CORRECTION', 'RETURN_RESTOCK', 'RETURN_QUARANTINE'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "transaction_status" AS ENUM ('COMPLETED', 'VOIDED', 'PARTIALLY_RETURNED', 'RETURNED'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "payment_method" AS ENUM ('CASH', 'GCASH', 'MAYA', 'BANK_TRANSFER'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "return_type" AS ENUM ('REFUND', 'EXCHANGE'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "return_item_direction" AS ENUM ('RETURNED', 'EXCHANGE_OUT'); EXCEPTION WHEN duplicate_object THEN null; END $$;

-- Tables
CREATE TABLE IF NOT EXISTS "users" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "full_name" text NOT NULL,
  "username" text NOT NULL UNIQUE,
  "email" text NOT NULL UNIQUE,
  "role" "user_role" NOT NULL,
  "password_hash" text NOT NULL,
  "pin_hash" text,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "token_hash" text NOT NULL UNIQUE,
  "expires_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "sessions_user_idx" ON "sessions" ("user_id");

CREATE TABLE IF NOT EXISTS "products" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "generic_name" text NOT NULL,
  "brand_name" text NOT NULL,
  "dosage" text NOT NULL,
  "form" text NOT NULL,
  "category" text NOT NULL,
  "base_unit" text NOT NULL,
  "selling_price" numeric(12, 2) NOT NULL,
  "cost_price" numeric(12, 2) NOT NULL,
  "is_vat_exempt_eligible" boolean DEFAULT false NOT NULL,
  "is_cold_chain" boolean DEFAULT false NOT NULL,
  "reorder_level" integer DEFAULT 30 NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "product_barcodes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "barcode" text NOT NULL UNIQUE,
  "label" text NOT NULL,
  "unit_multiplier" integer DEFAULT 1 NOT NULL,
  "unit_price_override" numeric(12, 2),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "product_barcodes_product_idx" ON "product_barcodes" ("product_id");

CREATE TABLE IF NOT EXISTS "inventory_batches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "batch_number" text NOT NULL,
  "supplier_name" text,
  "expiry_date" date NOT NULL,
  "quantity_initial" integer NOT NULL,
  "quantity_remaining" integer NOT NULL,
  "supplier_cost" numeric(12, 2) NOT NULL,
  "received_by_user_id" uuid REFERENCES "users"("id"),
  "received_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "inventory_batches_fefo_idx" ON "inventory_batches" ("product_id", "expiry_date");

CREATE TABLE IF NOT EXISTS "stock_adjustments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "batch_id" uuid NOT NULL REFERENCES "inventory_batches"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "adjustment_type" "adjustment_type" NOT NULL,
  "quantity_delta" integer NOT NULL,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "stock_adjustments_product_idx" ON "stock_adjustments" ("product_id", "created_at");

CREATE TABLE IF NOT EXISTS "transactions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "ref_code" text NOT NULL UNIQUE,
  "cashier_id" uuid NOT NULL REFERENCES "users"("id"),
  "status" "transaction_status" DEFAULT 'COMPLETED' NOT NULL,
  "gross_amount" numeric(12, 2) NOT NULL,
  "vatable_sales" numeric(12, 2) NOT NULL,
  "vat_amount" numeric(12, 2) NOT NULL,
  "vat_exempt_sales" numeric(12, 2) NOT NULL,
  "less_vat_amount" numeric(12, 2) NOT NULL,
  "discount_amount" numeric(12, 2) NOT NULL,
  "net_amount" numeric(12, 2) NOT NULL,
  "total_cost" numeric(12, 2) NOT NULL,
  "payment_method" "payment_method" NOT NULL,
  "cash_tendered" numeric(12, 2),
  "change_due" numeric(12, 2),
  "payment_reference" text,
  "is_sc_pwd" boolean DEFAULT false NOT NULL,
  "sc_pwd_name" text,
  "sc_pwd_id" text,
  "sc_pwd_type" text,
  "prescription_note" text,
  "voided_by_user_id" uuid REFERENCES "users"("id"),
  "void_reason" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "transactions_created_idx" ON "transactions" ("created_at");

CREATE TABLE IF NOT EXISTS "transaction_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "transaction_id" uuid NOT NULL REFERENCES "transactions"("id") ON DELETE CASCADE,
  "product_id" uuid NOT NULL REFERENCES "products"("id"),
  "batch_id" uuid NOT NULL REFERENCES "inventory_batches"("id"),
  "barcode_scanned" text,
  "unit_label" text NOT NULL,
  "unit_multiplier" integer DEFAULT 1 NOT NULL,
  "qty_units_sold" integer NOT NULL,
  "qty_deducted" integer NOT NULL,
  "unit_price" numeric(12, 2) NOT NULL,
  "batch_cost" numeric(12, 2) NOT NULL,
  "gross_subtotal" numeric(12, 2) NOT NULL,
  "is_vat_exempt_applied" boolean DEFAULT false NOT NULL,
  "less_vat" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "discount_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "subtotal" numeric(12, 2) NOT NULL,
  "qty_returned" integer DEFAULT 0 NOT NULL
);
CREATE INDEX IF NOT EXISTS "transaction_items_txn_idx" ON "transaction_items" ("transaction_id");
CREATE INDEX IF NOT EXISTS "transaction_items_product_idx" ON "transaction_items" ("product_id");

CREATE TABLE IF NOT EXISTS "returns" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "return_ref_code" text NOT NULL UNIQUE,
  "original_transaction_id" uuid NOT NULL REFERENCES "transactions"("id"),
  "processed_by_user_id" uuid NOT NULL REFERENCES "users"("id"),
  "approved_by_pharmacist_id" uuid NOT NULL REFERENCES "users"("id"),
  "type" "return_type" NOT NULL,
  "restocked" boolean NOT NULL,
  "reason" text NOT NULL,
  "returned_amount" numeric(12, 2) NOT NULL,
  "exchange_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "amount_adjusted" numeric(12, 2) NOT NULL,
  "payment_method" "payment_method" DEFAULT 'CASH' NOT NULL,
  "payment_reference" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "returns_txn_idx" ON "returns" ("original_transaction_id");

CREATE TABLE IF NOT EXISTS "return_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "return_id" uuid NOT NULL REFERENCES "returns"("id") ON DELETE CASCADE,
  "original_transaction_item_id" uuid REFERENCES "transaction_items"("id"),
  "product_id" uuid NOT NULL REFERENCES "products"("id"),
  "batch_id" uuid NOT NULL REFERENCES "inventory_batches"("id"),
  "direction" "return_item_direction" NOT NULL,
  "qty_base_units" integer NOT NULL,
  "unit_price" numeric(12, 2) NOT NULL,
  "line_amount" numeric(12, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS "audit_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "actor_user_id" uuid REFERENCES "users"("id"),
  "approved_by_user_id" uuid REFERENCES "users"("id"),
  "action" text NOT NULL,
  "entity_type" text NOT NULL,
  "entity_id" text,
  "summary" text NOT NULL,
  "metadata" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "audit_logs_created_idx" ON "audit_logs" ("created_at");
`.trim();

function escapeSqlString(str: string): string {
  const hasControl = /[\n\r\t\\]/.test(str);
  if (hasControl) {
    const escaped = str
      .replaceAll("\\", "\\\\")
      .replaceAll("'", "''")
      .replaceAll("\n", "\\n")
      .replaceAll("\r", "\\r")
      .replaceAll("\t", "\\t");
    return `E'${escaped}'`;
  }
  return `'${str.replaceAll("'", "''")}'`;
}

function serializeSqlValue(value: unknown, dataType?: string): string {
  if (value === null || value === undefined) {
    return "NULL";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "NULL";
  }
  if (value instanceof Date) {
    if (dataType === "date") {
      const y = value.getFullYear();
      const m = String(value.getMonth() + 1).padStart(2, "0");
      const d = String(value.getDate()).padStart(2, "0");
      return `'${y}-${m}-${d}'`;
    }
    return `'${value.toISOString()}'`;
  }
  if (typeof value === "object") {
    return `${escapeSqlString(JSON.stringify(value))}::jsonb`;
  }
  return escapeSqlString(String(value));
}

function getManilaTimeSlug(now: Date): string {
  const compactDate = getManilaCompactDate(now);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Manila",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const hh = parts.find((p) => p.type === "hour")?.value ?? "00";
  const mm = parts.find((p) => p.type === "minute")?.value ?? "00";
  const ss = parts.find((p) => p.type === "second")?.value ?? "00";
  return `${compactDate}-${hh}${mm}${ss}`;
}

async function runBackup() {
  const pool = getPool();
  const now = new Date();
  const backupsDir = path.join(process.cwd(), "backups");
  fs.mkdirSync(backupsDir, { recursive: true });

  const chunks: string[] = [
    `-- King DrugStore PostgreSQL Backup`,
    `-- Generated: ${formatManilaDateTime(now)} (Asia/Manila)`,
    `-- Source Database: king-ds-db (PostgreSQL)`,
    `-- Note: Active session tokens (sessions table) are intentionally excluded.`,
    ``,
    `BEGIN;`,
    ``,
    SCHEMA_DDL,
    ``,
  ];

  const rowCounts: Record<string, number> = {};

  for (const table of BACKUP_TABLES) {
    const colMeta = await pool.query<{
      column_name: string;
      data_type: string;
    }>(
      `SELECT column_name, data_type
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1
       ORDER BY ordinal_position ASC`,
      [table]
    );

    const colTypes = new Map(
      colMeta.rows.map((c) => [c.column_name, c.data_type])
    );

    const dataRes = await pool.query(`SELECT * FROM "${table}"`);
    rowCounts[table] = dataRes.rows.length;

    chunks.push(`-- Data for ${table} (${dataRes.rows.length} rows)`);
    if (dataRes.rows.length === 0) {
      chunks.push("");
      continue;
    }

    const columns = Object.keys(dataRes.rows[0]);
    const colList = columns.map((c) => `"${c}"`).join(", ");

    for (const row of dataRes.rows) {
      const values = columns
        .map((c) => serializeSqlValue(row[c], colTypes.get(c)))
        .join(", ");
      chunks.push(
        `INSERT INTO "${table}" (${colList}) VALUES (${values}) ON CONFLICT DO NOTHING;`
      );
    }
    chunks.push("");
  }

  chunks.push("COMMIT;");
  chunks.push("");

  const sqlOutput = chunks.join("\n");
  const slug = getManilaTimeSlug(now);
  const timestampedPath = path.join(backupsDir, `king-ds-backup-${slug}.sql`);
  const latestPath = path.join(backupsDir, "latest.sql");

  fs.writeFileSync(timestampedPath, sqlOutput, "utf8");
  fs.writeFileSync(latestPath, sqlOutput, "utf8");

  console.log("Database backup exported successfully:");
  console.log("  Timestamped file:", timestampedPath);
  console.log("  Latest snapshot :", latestPath);
  console.log("  Row counts      :", rowCounts);
}

runBackup()
  .catch((err) => {
    console.error("Backup failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await getPool().end();
  });
