"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Package,
  Pill,
  RotateCcw,
  ShoppingCart,
  Users,
} from "lucide-react";
import type { SessionUser } from "@/lib/auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: Array<SessionUser["role"]>;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/pos",
    label: "POS Counter",
    icon: ShoppingCart,
    roles: ["ADMIN", "PHARMACIST", "CASHIER"],
  },
  {
    href: "/returns",
    label: "Returns & Papalitan",
    icon: RotateCcw,
    roles: ["ADMIN", "PHARMACIST", "CASHIER"],
  },
  {
    href: "/pharmacist",
    label: "Pharmacist Alerts",
    icon: Activity,
    roles: ["ADMIN", "PHARMACIST"],
  },
  {
    href: "/inventory",
    label: "Inventory & Batches",
    icon: Package,
    roles: ["ADMIN", "PHARMACIST"],
  },
  {
    href: "/audit",
    label: "Audit Logs",
    icon: ClipboardList,
    roles: ["ADMIN", "PHARMACIST"],
  },
  {
    href: "/admin",
    label: "Owner Dashboard",
    icon: LayoutDashboard,
    roles: ["ADMIN"],
  },
  {
    href: "/admin/users",
    label: "Staff & PINs",
    icon: Users,
    roles: ["ADMIN"],
  },
];

export function AppShell({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  async function handleLogout() {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "same-origin",
    });
    window.location.assign(new URL("/login", window.location.origin).toString());
  }

  const roleBadgeClass =
    user.role === "ADMIN"
      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
      : user.role === "PHARMACIST"
        ? "border-amber-300 bg-amber-50 text-amber-800"
        : "border-slate-300 bg-slate-100 text-slate-800";

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="max-w-[1600px] mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6 overflow-x-auto">
            <Link
              href={
                user.role === "ADMIN"
                  ? "/admin"
                  : user.role === "PHARMACIST"
                    ? "/pharmacist"
                    : "/pos"
              }
              className="flex items-center gap-2 shrink-0"
            >
              <span className="h-8 w-8 rounded-md bg-[#059669] text-white flex items-center justify-center">
                <Pill className="h-4 w-4" />
              </span>
              <span className="font-bold text-sm tracking-tight text-slate-900">
                King DrugStore
              </span>
            </Link>

            <nav className="flex items-center gap-1">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active =
                  pathname === item.href ||
                  (item.href !== "/admin" && pathname.startsWith(`${item.href}/`));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      active
                        ? "bg-slate-900 text-white"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-2">
              <span className="text-xs font-medium text-slate-700">
                {user.fullName}
              </span>
              <Badge variant="outline" className={`text-[11px] ${roleBadgeClass}`}>
                {user.role}
              </Badge>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleLogout}
              className="h-8 text-xs border-slate-300"
            >
              <LogOut className="h-3.5 w-3.5 mr-1" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1600px] w-full mx-auto p-4">{children}</main>
    </div>
  );
}
