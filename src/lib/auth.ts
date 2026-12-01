import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { and, eq, gt, inArray, isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import { sessions, users } from "@/db/schema";

export const SESSION_COOKIE_NAME = "kingds_session";
const SESSION_DURATION_MS = 12 * 60 * 60 * 1000;

export type UserRole = "ADMIN" | "PHARMACIST" | "CASHIER";

export interface SessionUser {
  id: string;
  fullName: string;
  username: string;
  email: string;
  role: UserRole;
  hasPin: boolean;
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length >= 16) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET environment variable is not configured.");
  }
  return "dev-only-fallback-secret-king-ds";
}

export function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifySecretHash(plain: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = crypto.scryptSync(plain, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function hashSessionToken(token: string): string {
  return crypto
    .createHmac("sha256", getAuthSecret())
    .update(token)
    .digest("hex");
}

export function getDefaultRouteForRole(role: UserRole): string {
  if (role === "ADMIN") return "/admin";
  if (role === "PHARMACIST") return "/pharmacist";
  return "/pos";
}

export async function createSession(userId: string): Promise<void> {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  await db.insert(sessions).values({
    userId,
    tokenHash,
    expiresAt,
  });

  const reqHeaders = await headers();
  const forwardedProto = reqHeaders.get("x-forwarded-proto");
  const isHttps = forwardedProto === "https" || process.env.VERCEL === "1";

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isHttps,
    expires: expiresAt,
  });
}

export async function destroyCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (rawToken) {
    try {
      const db = getDb();
      await db
        .delete(sessions)
        .where(eq(sessions.tokenHash, hashSessionToken(rawToken)));
    } catch (err) {
      console.error("Failed to remove session row on logout:", err);
    }
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const db = getDb();
  const now = new Date();

  const rows = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      username: users.username,
      email: users.email,
      role: users.role,
      pinHash: users.pinHash,
      isActive: users.isActive,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);

  const row = rows[0];
  if (!row || !row.isActive) return null;

  return {
    id: row.id,
    fullName: row.fullName,
    username: row.username,
    email: row.email,
    role: row.role,
    hasPin: Boolean(row.pinHash),
  };
}

export async function requireAuth(
  allowedRoles?: UserRole[]
): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AuthError("Authentication required.", 401);
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    throw new AuthError("Insufficient permissions for this action.", 403);
  }
  return user;
}

/**
 * Verifies a 4-digit override PIN against active users holding one of `allowedRoles`.
 */
export async function verifyOverridePin(
  pin: string,
  allowedRoles: UserRole[] = ["ADMIN", "PHARMACIST"]
): Promise<{ id: string; fullName: string; role: UserRole } | null> {
  if (!/^\d{4}$/.test(pin)) return null;

  const db = getDb();
  const candidates = await db
    .select({
      id: users.id,
      fullName: users.fullName,
      role: users.role,
      pinHash: users.pinHash,
    })
    .from(users)
    .where(
      and(
        eq(users.isActive, true),
        inArray(users.role, allowedRoles),
        isNotNull(users.pinHash)
      )
    );

  for (const candidate of candidates) {
    if (candidate.pinHash && verifySecretHash(pin, candidate.pinHash)) {
      return {
        id: candidate.id,
        fullName: candidate.fullName,
        role: candidate.role,
      };
    }
  }
  return null;
}
