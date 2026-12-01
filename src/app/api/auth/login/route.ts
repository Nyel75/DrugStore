import { NextResponse } from "next/server";
import { z } from "zod";
import { eq, or } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import { auditLogs, users } from "@/db/schema";
import {
  createSession,
  getDefaultRouteForRole,
  verifySecretHash,
} from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Username or email is required"),
  password: z.string().min(1, "Password is required"),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { identifier, password } = loginSchema.parse(body);

    const db = getDb();
    const normalized = identifier.toLowerCase();
    const matched = await db
      .select()
      .from(users)
      .where(
        or(eq(users.username, normalized), eq(users.email, normalized))
      )
      .limit(1);

    const user = matched[0];
    if (!user || !user.isActive || !verifySecretHash(password, user.passwordHash)) {
      metric("auth.login", 1, { outcome: "invalid" });
      return NextResponse.json(
        { error: "Invalid username/email or password." },
        { status: 401 }
      );
    }

    await createSession(user.id);
    await db.insert(auditLogs).values({
      actorUserId: user.id,
      action: "USER_LOGIN",
      entityType: "user",
      entityId: user.id,
      summary: `${user.fullName} (${user.role}) signed in`,
    });

    metric("auth.login", 1, { outcome: "success", role: user.role });

    return NextResponse.json({
      user: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        role: user.role,
        hasPin: Boolean(user.pinHash),
      },
      redirectTo: getDefaultRouteForRole(user.role),
    });
  } catch (error) {
    return handleApiError(error, "POST /api/auth/login");
  }
}
