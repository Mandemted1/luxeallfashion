import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DashboardContent } from "@/components/dashboard-content";
import { getDashboardData } from "@/lib/dashboard";
import { adminNav } from "@/lib/nav";
import { canView, getSessionAdmin } from "@/lib/permissions";

export const metadata: Metadata = {
  title: "Dashboard | Luxe All Fashion Admin",
};

export default async function DashboardPage() {
  const admin = await getSessionAdmin();
  if (!admin) redirect("/login");
  if (admin.role !== "OWNER") {
    // Staff start on their first allowed page instead.
    const first = adminNav.find((item) => item.page && canView(admin, item.page));
    if (first) redirect(first.href);
    return (
      <div>
        <h1 className="text-3xl font-semibold">Welcome</h1>
        <p className="mt-4 text-sm text-black/60">Your account has no pages yet. Ask an owner to give you access.</p>
      </div>
    );
  }

  const data = await getDashboardData();
  return <DashboardContent data={data} />;
}
