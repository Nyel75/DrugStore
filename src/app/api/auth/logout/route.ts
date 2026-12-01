import { NextResponse } from "next/server";
import { destroyCurrentSession } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

export async function POST() {
  try {
    await destroyCurrentSession();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error, "POST /api/auth/logout");
  }
}
