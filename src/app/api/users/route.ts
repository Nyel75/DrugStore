import { NextResponse } from "next/server";
import { z } from "zod";
import { asc, eq, or } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLogs, users } from "@/db/schema";
import { hashSecret, requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

const createUserSchema = z.object({
  fullName: z.string().trim().min(2),
  username: z.string().trim().min(3),
  email: z.string().trim().email(),
  role: z.enum(["ADMIN", "PHARMACIST", "CASHIER"]),
  password: z.string().min(6, "Password must be at least 6 characters"),
  pin: z
    .string()
    .regex(/^\d{4}$/, "PIN must be exactly 4 digits")
    .optional()
    .nullable(),
});

export async function GET() {
  try {
    await requireAuth(["ADMIN"]);
    const db = getDb();
    const rows = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        username: users.username,
        email: users.email,
        role: users.role,
        pinHash: users.pinHash,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(asc(users.createdAt));

    return NextResponse.json({
      users: rows.map((u) => ({
        id: u.id,
        fullName: u.fullName,
        username: u.username,
        email: u.email,
        role: u.role,
        hasPin: Boolean(u.pinHash),
        isActive: u.isActive,
        createdAt: u.createdAt,
      })),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/users");
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAuth(["ADMIN"]);
    const body = await request.json();
    const data = createUserSchema.parse(body);

    const db = getDb();
    const normalizedUsername = data.username.toLowerCase();
    const normalizedEmail = data.email.toLowerCase();

    const dup = await db
      .select({ id: users.id })
      .from(users)
      .where(
        or(
          eq(users.username, normalizedUsername),
          eq(users.email, normalizedEmail)
        )
      )
      .limit(1);

    if (dup[0]) {
      return NextResponse.json(
        { error: "Username or email is already taken." },
        { status: 409 }
      );
    }

    const [created] = await db
      .insert(users)
      .values({
        fullName: data.fullName,
        username: normalizedUsername,
        email: normalizedEmail,
        role: data.role,
        passwordHash: hashSecret(data.password),
        pinHash: data.pin ? hashSecret(data.pin) : null,
      })
      .returning();

    await db.insert(auditLogs).values({
      actorUserId: admin.id,
      action: "USER_CREATED",
      entityType: "user",
      entityId: created.id,
      summary: `Created ${created.role} account for ${created.fullName} (@${created.username})`,
    });

    return NextResponse.json(
      {
        user: {
          id: created.id,
          fullName: created.fullName,
          username: created.username,
          email: created.email,
          role: created.role,
          hasPin: Boolean(created.pinHash),
          isActive: created.isActive,
          createdAt: created.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error, "POST /api/users");
  }
}
