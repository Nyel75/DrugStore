import { NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLogs, sessions, users } from "@/db/schema";
import { hashSecret, requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).optional(),
  role: z.enum(["ADMIN", "PHARMACIST", "CASHIER"]).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(6).optional(),
  pin: z
    .string()
    .regex(/^\d{4}$/, "PIN must be 4 digits")
    .nullable()
    .optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAuth(["ADMIN"]);
    const { id } = await context.params;
    const body = await request.json();
    const data = updateUserSchema.parse(body);

    if (id === admin.id && data.isActive === false) {
      return NextResponse.json(
        { error: "You cannot deactivate your own Admin account." },
        { status: 400 }
      );
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    const [updated] = await db
      .update(users)
      .set({
        fullName: data.fullName ?? existing.fullName,
        role: data.role ?? existing.role,
        isActive: data.isActive ?? existing.isActive,
        passwordHash: data.password
          ? hashSecret(data.password)
          : existing.passwordHash,
        pinHash:
          data.pin === undefined
            ? existing.pinHash
            : data.pin === null
              ? null
              : hashSecret(data.pin),
      })
      .where(eq(users.id, id))
      .returning();

    if (data.isActive === false) {
      await db.delete(sessions).where(eq(sessions.userId, id));
    }

    await db.insert(auditLogs).values({
      actorUserId: admin.id,
      action: "USER_UPDATED",
      entityType: "user",
      entityId: id,
      summary: `Updated staff account ${updated.fullName} (${updated.role}, active=${updated.isActive})`,
    });

    return NextResponse.json({
      user: {
        id: updated.id,
        fullName: updated.fullName,
        username: updated.username,
        email: updated.email,
        role: updated.role,
        hasPin: Boolean(updated.pinHash),
        isActive: updated.isActive,
        createdAt: updated.createdAt,
      },
    });
  } catch (error) {
    return handleApiError(error, "PATCH /api/users/[id]");
  }
}
