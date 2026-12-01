import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "./auth";
import { InsufficientStockError } from "./pricing";

export function handleApiError(error: unknown, context: string) {
  if (error instanceof AuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof InsufficientStockError) {
    return NextResponse.json(
      {
        error: error.message,
        productName: error.productName,
        availableQty: error.availableQty,
        requestedQty: error.requestedQty,
      },
      { status: 409 }
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Invalid request payload.",
        details: error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }
  if (error instanceof Error && error.message.startsWith("BAD_REQUEST:")) {
    return NextResponse.json(
      { error: error.message.replace("BAD_REQUEST:", "").trim() },
      { status: 400 }
    );
  }
  if (error instanceof Error && error.message.startsWith("NOT_FOUND:")) {
    return NextResponse.json(
      { error: error.message.replace("NOT_FOUND:", "").trim() },
      { status: 404 }
    );
  }
  if (error instanceof Error && error.message.startsWith("FORBIDDEN:")) {
    return NextResponse.json(
      { error: error.message.replace("FORBIDDEN:", "").trim() },
      { status: 403 }
    );
  }

  console.error(`[API Error] ${context}:`, error);
  return NextResponse.json(
    { error: "An unexpected server error occurred." },
    { status: 500 }
  );
}
