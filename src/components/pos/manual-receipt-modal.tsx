"use client";

import { useEffect, useState } from "react";
import { Check, CheckCircle2, Copy, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { formatPeso } from "@/lib/format";
import { formatManilaDateTime } from "@/lib/time";
import type { ReceiptData } from "./types";

interface ManualReceiptModalProps {
  receipt: ReceiptData | null;
  onDone: () => void;
}

export function ManualReceiptModal({
  receipt,
  onDone,
}: ManualReceiptModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!receipt) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Enter") {
        e.preventDefault();
        onDone();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [receipt, onDone]);

  if (!receipt) return null;

  async function copyRef() {
    if (!receipt) return;
    await navigator.clipboard.writeText(receipt.refCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <Dialog open={Boolean(receipt)} onOpenChange={(open) => !open && onDone()}>
      <DialogContent className="sm:max-w-lg bg-white border-slate-200">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[#059669]">
              <CheckCircle2 className="h-5 w-5" />
              Payment Recorded — Manual Receipt Card
            </span>
            <Badge
              variant="outline"
              className="border-emerald-300 bg-emerald-50 text-emerald-800"
            >
              PAID
            </Badge>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-600">
            Copy these exact BIR figures onto your handwritten Sales Invoice /
            Official Receipt. No printer required.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
              Transaction Reference Code
            </div>
            <div className="font-mono text-lg font-bold text-slate-900">
              {receipt.refCode}
            </div>
            <div className="text-[11px] text-slate-600">
              {formatManilaDateTime(receipt.createdAt)} · Cashier:{" "}
              {receipt.cashierName}
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={copyRef}
            className="shrink-0 bg-white"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 mr-1" />
                Copy Code
              </>
            )}
          </Button>
        </div>

        {/* Exact BIR Handwritten OR Summary */}
        <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2 text-sm">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 pb-1">
            <FileText className="h-3.5 w-3.5" />
            BIR Manual Official Receipt Breakdown
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600">Total Sales (VAT-Inclusive)</span>
            <span className="font-mono font-medium tabular-nums">
              {formatPeso(receipt.grossAmount)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600">Less: VAT</span>
            <span className="font-mono font-medium tabular-nums">
              {formatPeso(receipt.lessVatAmount)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600">Net of VAT</span>
            <span className="font-mono font-medium tabular-nums">
              {formatPeso(receipt.netOfVat)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600">Less: 20% SC/PWD Discount</span>
            <span className="font-mono font-medium text-emerald-700 tabular-nums">
              -{formatPeso(receipt.discountAmount)}
            </span>
          </div>
          <Separator />
          <div className="flex justify-between text-base font-bold text-slate-900">
            <span>Total Amount Due</span>
            <span className="font-mono tabular-nums">
              {formatPeso(receipt.netAmount)}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 text-[11px] text-slate-600 border-t border-slate-100">
            <div>
              <div>VATable Sales</div>
              <div className="font-mono font-semibold text-slate-800">
                {formatPeso(receipt.vatableSales)}
              </div>
            </div>
            <div>
              <div>VAT-Exempt Sales</div>
              <div className="font-mono font-semibold text-slate-800">
                {formatPeso(receipt.vatExemptSales)}
              </div>
            </div>
            <div>
              <div>12% VAT</div>
              <div className="font-mono font-semibold text-slate-800">
                {formatPeso(receipt.vatAmount)}
              </div>
            </div>
          </div>
        </div>

        {/* Payment & SC/PWD Info */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs space-y-1">
          <div className="flex justify-between">
            <span className="text-slate-600">Payment Method</span>
            <span className="font-semibold text-slate-900">
              {receipt.paymentMethod}
              {receipt.paymentReference
                ? ` · Ref ${receipt.paymentReference}`
                : ""}
            </span>
          </div>
          {receipt.paymentMethod === "CASH" && receipt.cashTendered !== null ? (
            <div className="flex justify-between">
              <span className="text-slate-600">
                Cash Tendered: {formatPeso(receipt.cashTendered)}
              </span>
              <span className="font-semibold text-emerald-700 font-mono">
                Change: {formatPeso(receipt.changeDue)}
              </span>
            </div>
          ) : null}
          {receipt.isScPwd ? (
            <div className="text-emerald-800 pt-1 border-t border-slate-200">
              <span className="font-semibold">{receipt.scPwdType}:</span>{" "}
              {receipt.scPwdName} ({receipt.scPwdId})
            </div>
          ) : null}
        </div>

        {/* Batches Dispensed (FEFO traceability) */}
        <div className="max-h-32 overflow-y-auto rounded-md border border-slate-200 text-xs">
          <table className="w-full">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="text-left px-2.5 py-1.5 font-medium">Item</th>
                <th className="text-left px-2.5 py-1.5 font-medium">
                  FEFO Batch
                </th>
                <th className="text-right px-2.5 py-1.5 font-medium">
                  Base Qty
                </th>
                <th className="text-right px-2.5 py-1.5 font-medium">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {receipt.items.map((it, idx) => (
                <tr key={`${it.batchId}-${idx}`}>
                  <td className="px-2.5 py-1.5 font-medium text-slate-800">
                    {it.brandName} {it.dosage}
                  </td>
                  <td className="px-2.5 py-1.5 font-mono text-[11px] text-slate-600">
                    {it.batchNumber} ({it.expiryDate})
                  </td>
                  <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                    {it.qtyDeducted}
                  </td>
                  <td className="px-2.5 py-1.5 text-right font-mono tabular-nums">
                    {formatPeso(it.subtotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <DialogFooter>
          <Button
            type="button"
            onClick={onDone}
            className="w-full bg-[#059669] hover:bg-[#047857] text-white font-semibold"
          >
            Done / Next Customer (Enter)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
