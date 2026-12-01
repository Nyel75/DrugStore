"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ScPwdMetadata } from "./types";

interface ScPwdModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: ScPwdMetadata;
  onApply: (next: ScPwdMetadata) => void;
  onClear: () => void;
}

function ScPwdForm({
  value,
  onApply,
  onClear,
  onClose,
}: {
  value: ScPwdMetadata;
  onApply: (next: ScPwdMetadata) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const [customerName, setCustomerName] = useState(value.customerName);
  const [idNumber, setIdNumber] = useState(value.idNumber);
  const [type, setType] = useState<"SC" | "PWD">(value.type);
  const [prescriptionNote, setPrescriptionNote] = useState(
    value.prescriptionNote
  );
  const [error, setError] = useState<string | null>(null);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!customerName.trim() || !idNumber.trim()) {
      setError("Customer Full Name and OSCA/PWD ID Number are mandatory.");
      return;
    }
    onApply({
      enabled: true,
      customerName: customerName.trim(),
      idNumber: idNumber.trim(),
      type,
      prescriptionNote: prescriptionNote.trim(),
    });
    onClose();
  }

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setType("SC")}
          className={`rounded-md border px-3 py-2 text-xs font-semibold transition-colors ${
            type === "SC"
              ? "border-[#059669] bg-emerald-50 text-emerald-800"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Senior Citizen (OSCA)
        </button>
        <button
          type="button"
          onClick={() => setType("PWD")}
          className={`rounded-md border px-3 py-2 text-xs font-semibold transition-colors ${
            type === "PWD"
              ? "border-[#059669] bg-emerald-50 text-emerald-800"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Person With Disability
        </button>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="sc-name">Customer Full Name *</Label>
        <Input
          id="sc-name"
          value={customerName}
          onChange={(e) => setCustomerName(e.target.value)}
          placeholder="e.g. Remedios Bautista"
          autoFocus
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="sc-id">OSCA / PWD ID Number *</Label>
        <Input
          id="sc-id"
          value={idNumber}
          onChange={(e) => setIdNumber(e.target.value)}
          placeholder="e.g. OSCA-MNL-2021-4412"
          className="font-mono"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="sc-note">Prescription / Booklet Note (Optional)</Label>
        <Textarea
          id="sc-note"
          value={prescriptionNote}
          onChange={(e) => setPrescriptionNote(e.target.value)}
          placeholder="e.g. Rx #4412 — Maintenance Meds 30 days"
          rows={2}
        />
      </div>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      ) : null}

      <DialogFooter className="flex items-center justify-between sm:justify-between gap-2">
        {value.enabled ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onClear();
              onClose();
            }}
            className="border-red-200 text-red-700 hover:bg-red-50"
          >
            Remove Discount
          </Button>
        ) : (
          <div />
        )}
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            className="bg-[#059669] hover:bg-[#047857] text-white"
          >
            Apply SC/PWD Discount
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}

export function ScPwdModal({
  open,
  onOpenChange,
  value,
  onApply,
  onClear,
}: ScPwdModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-white border-slate-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900">
            <ShieldCheck className="h-5 w-5 text-[#059669]" />
            Senior Citizen / PWD Discount Compliance
          </DialogTitle>
          <DialogDescription className="text-slate-600 text-xs">
            Removes 12% VAT and applies 20% discount exclusively to VAT-exempt
            eligible medicines in the cart (BIR/OSCA compliant).
          </DialogDescription>
        </DialogHeader>

        {open ? (
          <ScPwdForm
            value={value}
            onApply={onApply}
            onClear={onClear}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
