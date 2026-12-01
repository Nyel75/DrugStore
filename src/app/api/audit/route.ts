import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import { auditLogs, users } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

export async function GET(request: Request) {
  try {
    await requireAuth(["ADMIN", "PHARMACIST"]);
    const { searchParams } = new URL(request.url);
    const action = (searchParams.get("action") ?? "").trim();
    const q = (searchParams.get("q") ?? "").trim().toLowerCase();
    const format = searchParams.get("format");

    const db = getDb();
    const actorUsers = alias(users, "actor_users");
    const approverUsers = alias(users, "approver_users");

    const rows = await db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        summary: auditLogs.summary,
        createdAt: auditLogs.createdAt,
        actorName: actorUsers.fullName,
        actorRole: actorUsers.role,
        approverName: approverUsers.fullName,
      })
      .from(auditLogs)
      .leftJoin(actorUsers, eq(auditLogs.actorUserId, actorUsers.id))
      .leftJoin(approverUsers, eq(auditLogs.approvedByUserId, approverUsers.id))
      .where(action && action !== "ALL" ? and(eq(auditLogs.action, action)) : undefined)
      .orderBy(desc(auditLogs.createdAt))
      .limit(250);

    const filtered = rows.filter((r) => {
      if (!q) return true;
      return (
        r.summary.toLowerCase().includes(q) ||
        r.action.toLowerCase().includes(q) ||
        (r.actorName ?? "").toLowerCase().includes(q) ||
        (r.approverName ?? "").toLowerCase().includes(q)
      );
    });

    if (format === "csv") {
      const header = "Timestamp,Action,Entity,Actor,Role,Approved By,Summary";
      const csvRows = filtered.map((r) => {
        const escape = (val: string | null | undefined) =>
          `"${String(val ?? "").replaceAll('"', '""')}"`;
        return [
          escape(new Date(r.createdAt).toISOString()),
          escape(r.action),
          escape(r.entityType),
          escape(r.actorName),
          escape(r.actorRole),
          escape(r.approverName),
          escape(r.summary),
        ].join(",");
      });
      const csvBody = [header, ...csvRows].join("\n");
      return new NextResponse(csvBody, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="king-ds-audit-log.csv"',
        },
      });
    }

    return NextResponse.json({ logs: filtered });
  } catch (error) {
    return handleApiError(error, "GET /api/audit");
  }
}
