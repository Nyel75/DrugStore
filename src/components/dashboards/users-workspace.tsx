"use client";

import { useCallback, useEffect, useState } from "react";
import { KeyRound, Plus, UserCog } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface StaffRow {
  id: string;
  fullName: string;
  username: string;
  email: string;
  role: "ADMIN" | "PHARMACIST" | "CASHIER";
  hasPin: boolean;
  isActive: boolean;
}

export function UsersWorkspace() {
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<StaffRow | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newForm, setNewForm] = useState({
    fullName: "",
    username: "",
    email: "",
    role: "CASHIER" as "ADMIN" | "PHARMACIST" | "CASHIER",
    password: "",
    pin: "",
  });

  const [editForm, setEditForm] = useState({
    role: "CASHIER" as "ADMIN" | "PHARMACIST" | "CASHIER",
    password: "",
    pin: "",
  });

  const loadStaff = useCallback(async () => {
    const res = await fetch("/api/users");
    if (res.ok) {
      const json = await res.json();
      setStaff(json.users ?? []);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/users");
      if (res.ok && !cancelled) {
        const json = await res.json();
        setStaff(json.users ?? []);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: newForm.fullName,
        username: newForm.username,
        email: newForm.email,
        role: newForm.role,
        password: newForm.password,
        pin: newForm.pin.trim() || null,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json.error ?? "Failed to create staff.");
      return;
    }
    setAddOpen(false);
    setNewForm({
      fullName: "",
      username: "",
      email: "",
      role: "CASHIER",
      password: "",
      pin: "",
    });
    await loadStaff();
  }

  async function handleUpdateUser(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setErrorMsg(null);
    const payload: Record<string, unknown> = { role: editForm.role };
    if (editForm.password.trim()) payload.password = editForm.password;
    if (editForm.pin.trim()) payload.pin = editForm.pin.trim();

    const res = await fetch(`/api/users/${editTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json.error ?? "Failed to update staff.");
      return;
    }
    setEditTarget(null);
    await loadStaff();
  }

  async function toggleActive(u: StaffRow) {
    setErrorMsg(null);
    const res = await fetch(`/api/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json.error ?? "Could not change active status.");
      return;
    }
    await loadStaff();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <UserCog className="h-5 w-5 text-[#059669]" />
            Staff Roles &amp; 4-Digit Override PINs
          </h1>
          <p className="text-xs text-slate-600">
            Manage Admin, Pharmacist, and Cashier accounts. Only active
            Pharmacist and Admin PINs authorize voids, returns, and exchanges.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setAddOpen(true);
          }}
          className="bg-[#059669] hover:bg-[#047857] text-white text-xs"
        >
          <Plus className="h-4 w-4 mr-1.5" />
          Add Staff
        </Button>
      </div>

      {errorMsg ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {errorMsg}
        </div>
      ) : null}

      <Card className="border-slate-200 bg-white shadow-xs">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead className="text-xs">Staff Name</TableHead>
                <TableHead className="text-xs">Username / Email</TableHead>
                <TableHead className="text-xs">Role</TableHead>
                <TableHead className="text-xs">4-Digit PIN</TableHead>
                <TableHead className="text-xs">Status</TableHead>
                <TableHead className="text-xs text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {staff.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="font-semibold text-sm text-slate-900">
                    {u.fullName}
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="font-mono text-slate-800">@{u.username}</div>
                    <div className="text-slate-500">{u.email}</div>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${
                        u.role === "ADMIN"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : u.role === "PHARMACIST"
                            ? "border-amber-200 bg-amber-50 text-amber-800"
                            : "border-slate-300 bg-slate-100 text-slate-700"
                      }`}
                    >
                      {u.role}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs">
                    {u.hasPin ? (
                      <Badge
                        variant="outline"
                        className="border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px]"
                      >
                        PIN Configured
                      </Badge>
                    ) : (
                      <span className="text-slate-400">None</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${
                        u.isActive
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-red-200 bg-red-50 text-red-700"
                      }`}
                    >
                      {u.isActive ? "Active" : "Disabled"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right space-x-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setErrorMsg(null);
                        setEditTarget(u);
                        setEditForm({ role: u.role, password: "", pin: "" });
                      }}
                      className="h-7 text-xs"
                    >
                      <KeyRound className="h-3 w-3 mr-1" />
                      Role / PIN
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void toggleActive(u)}
                      className="h-7 text-xs"
                    >
                      {u.isActive ? "Disable" : "Enable"}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Add Staff Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md bg-white border-slate-200">
          <DialogHeader>
            <DialogTitle>Add Staff Member</DialogTitle>
            <DialogDescription className="text-xs">
              Assign role and optional 4-digit override PIN.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>Full Name *</Label>
              <Input
                value={newForm.fullName}
                onChange={(e) =>
                  setNewForm({ ...newForm, fullName: e.target.value })
                }
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Username *</Label>
                <Input
                  value={newForm.username}
                  onChange={(e) =>
                    setNewForm({ ...newForm, username: e.target.value })
                  }
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Role *</Label>
                <select
                  value={newForm.role}
                  onChange={(e) =>
                    setNewForm({
                      ...newForm,
                      role: e.target.value as "ADMIN" | "PHARMACIST" | "CASHIER",
                    })
                  }
                  className="w-full h-9 rounded border border-slate-300 bg-white px-2 text-xs"
                >
                  <option value="CASHIER">Cashier</option>
                  <option value="PHARMACIST">Pharmacist</option>
                  <option value="ADMIN">Admin (Owner)</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Email *</Label>
              <Input
                type="email"
                value={newForm.email}
                onChange={(e) =>
                  setNewForm({ ...newForm, email: e.target.value })
                }
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Password (min 6 chars) *</Label>
                <Input
                  type="password"
                  value={newForm.password}
                  onChange={(e) =>
                    setNewForm({ ...newForm, password: e.target.value })
                  }
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>4-Digit PIN (Pharmacist/Admin)</Label>
                <Input
                  type="password"
                  maxLength={4}
                  inputMode="numeric"
                  value={newForm.pin}
                  onChange={(e) =>
                    setNewForm({ ...newForm, pin: e.target.value })
                  }
                  placeholder="Optional"
                  className="font-mono"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-[#059669] hover:bg-[#047857] text-white"
              >
                Create Staff
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Role / PIN Dialog */}
      <Dialog
        open={Boolean(editTarget)}
        onOpenChange={(o) => !o && setEditTarget(null)}
      >
        <DialogContent className="sm:max-w-sm bg-white border-slate-200">
          <DialogHeader>
            <DialogTitle>Update {editTarget?.fullName}</DialogTitle>
            <DialogDescription className="text-xs">
              Leave password or PIN blank to keep unchanged.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdateUser} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>Role</Label>
              <select
                value={editForm.role}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    role: e.target.value as "ADMIN" | "PHARMACIST" | "CASHIER",
                  })
                }
                className="w-full h-9 rounded border border-slate-300 bg-white px-2 text-xs"
              >
                <option value="CASHIER">Cashier</option>
                <option value="PHARMACIST">Pharmacist</option>
                <option value="ADMIN">Admin (Owner)</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label>New Password (optional)</Label>
              <Input
                type="password"
                value={editForm.password}
                onChange={(e) =>
                  setEditForm({ ...editForm, password: e.target.value })
                }
              />
            </div>
            <div className="space-y-1">
              <Label>New 4-Digit PIN (optional)</Label>
              <Input
                type="password"
                maxLength={4}
                inputMode="numeric"
                value={editForm.pin}
                onChange={(e) =>
                  setEditForm({ ...editForm, pin: e.target.value })
                }
                placeholder="••••"
                className="font-mono"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-[#059669] hover:bg-[#047857] text-white"
              >
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
