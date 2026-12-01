"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Pill, ShieldCheck, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const DEMO_ACCOUNTS = [
  {
    label: "Admin (Owner)",
    username: "admin",
    password: "admin123",
    note: "Full analytics, audit & PIN 1234",
  },
  {
    label: "Pharmacist",
    username: "pharmacist",
    password: "pharma123",
    note: "Batches, alerts & PIN 5678",
  },
  {
    label: "Cashier",
    username: "cashier",
    password: "cashier123",
    note: "POS checkout & SC/PWD billing",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submitCredentials(userId: string, pass: string) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: userId, password: pass }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Login failed.");
        return;
      }
      router.push(data.redirectTo || "/pos");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitCredentials(identifier, password);
  }

  return (
    <main className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center gap-3 justify-center">
          <div className="h-10 w-10 rounded-lg bg-[#059669] text-white flex items-center justify-center shadow-xs">
            <Pill className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              King DrugStore
            </h1>
            <p className="text-xs text-slate-600">
              Pharmacy POS &amp; FEFO Inventory Control
            </p>
          </div>
        </div>

        <Card className="border-slate-200 bg-white shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2 text-slate-900">
              <Lock className="h-4 w-4 text-slate-500" />
              Staff Sign In
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="identifier">Username or Email</Label>
                <Input
                  id="identifier"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. cashier or admin@kingdrugstore.ph"
                  autoFocus
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  required
                />
              </div>

              {error ? (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </div>
              ) : null}

              <Button
                type="submit"
                disabled={loading}
                className="w-full bg-[#059669] hover:bg-[#047857] text-white font-semibold"
              >
                {loading ? "Signing in..." : "Sign In"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <UserCheck className="h-3.5 w-3.5" />
              Quick Demo Access
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.username}
                type="button"
                disabled={loading}
                onClick={() => {
                  setIdentifier(acc.username);
                  setPassword(acc.password);
                  void submitCredentials(acc.username, acc.password);
                }}
                className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-2 text-left transition-colors"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {acc.label}
                  </div>
                  <div className="text-xs text-slate-600">{acc.note}</div>
                </div>
                <span className="font-mono text-xs text-slate-700 bg-white border border-slate-200 px-2 py-0.5 rounded">
                  {acc.username}
                </span>
              </button>
            ))}
            <p className="text-[11px] text-slate-500 flex items-center gap-1 pt-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              Sensitive overrides (voids/returns) require Pharmacist PIN 5678 or Admin PIN 1234.
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
