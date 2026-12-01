import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { AdminDashboard } from "@/components/dashboards/admin-dashboard";

export default async function AdminPage() {
  try {
    await requireAuth(["ADMIN"]);
  } catch {
    redirect("/pos");
  }
  return <AdminDashboard />;
}
