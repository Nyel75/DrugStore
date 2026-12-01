import { defineConfig } from "drizzle-kit";

const rawUrl =
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.POSTGRES_URL_NON_POOLING ||
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  "";

function buildDbCredentials(connectionUrl: string) {
  if (!connectionUrl) {
    return { url: "" };
  }
  try {
    const parsed = new URL(connectionUrl);
    const isLocal =
      parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    return {
      host: parsed.hostname,
      port: Number(parsed.port || "5432"),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: parsed.pathname.replace(/^\//, ""),
      ssl: isLocal ? false : { rejectUnauthorized: false },
    };
  } catch {
    return { url: connectionUrl };
  }
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: buildDbCredentials(rawUrl),
});
