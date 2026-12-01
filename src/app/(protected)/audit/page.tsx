import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { AuditWorkspace } from "@/components/dashboards/audit-workspace";

export default async function AuditPage() {
  try {
    await requireAuth(["ADMIN", "PHARMACIST"]);
  } catch {
    redirect("/pos");
  }
  return <AuditWorkspace />;
}
