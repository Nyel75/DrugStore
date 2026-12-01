import { NextResponse } from "next/server";
import { z } from "zod";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import { auditLogs } from "@/db/schema";
import { requireAuth, verifyOverridePin } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

const verifyPinSchema = z.object({
  pin: z.string().regex(/^\d{4}$/, "PIN must be 4 digits"),
  reason: z.string().trim().optional(),
});

export async function POST(request: Request) {
  try {
    const actor = await requireAuth();
    const body = await request.json();
    const { pin, reason } = verifyPinSchema.parse(body);

    const approver = await verifyOverridePin(pin, ["ADMIN", "PHARMACIST"]);
    const db = getDb();

    if (!approver) {
      await db.insert(auditLogs).values({
        actorUserId: actor.id,
        action: "PIN_OVERRIDE_FAILED",
        entityType: "auth",
        summary: `Failed 4-digit PIN override attempt by ${actor.fullName}${reason ? ` (${reason})` : ""}`,
      });
      metric("auth.pin_override", 1, { outcome: "rejected" });
      return NextResponse.json(
        { error: "Invalid Pharmacist or Admin 4-digit PIN." },
        { status: 403 }
      );
    }

    metric("auth.pin_override", 1, { outcome: "approved" });
    return NextResponse.json({
      approved: true,
      approver,
    });
  } catch (error) {
    return handleApiError(error, "POST /api/auth/verify-pin");
  }
}
