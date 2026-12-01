import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { InventoryWorkspace } from "@/components/inventory/inventory-workspace";

export default async function InventoryPage() {
  try {
    await requireAuth(["ADMIN", "PHARMACIST"]);
  } catch {
    redirect("/pos");
  }
  return <InventoryWorkspace />;
}
