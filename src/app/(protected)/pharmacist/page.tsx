import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { PharmacistDashboard } from "@/components/dashboards/pharmacist-dashboard";

export default async function PharmacistPage() {
  try {
    await requireAuth(["ADMIN", "PHARMACIST"]);
  } catch {
    redirect("/pos");
  }
  return <PharmacistDashboard />;
}
