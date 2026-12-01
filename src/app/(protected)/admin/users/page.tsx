import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { UsersWorkspace } from "@/components/dashboards/users-workspace";

export default async function UsersPage() {
  try {
    await requireAuth(["ADMIN"]);
  } catch {
    redirect("/pos");
  }
  return <UsersWorkspace />;
}
