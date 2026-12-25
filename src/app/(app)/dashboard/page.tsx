"use client";
import { useMe } from "@/lib/store";
import { AdminDashboard } from "@/features/dashboard/AdminDashboard";
import { OfficeDashboard } from "@/features/dashboard/OfficeDashboard";
import { AgentDashboard } from "@/features/dashboard/AgentDashboard";

/* One route, three role-specific dashboards. */
export default function DashboardPage() {
  const me = useMe();
  if (!me) return null;
  if (me.role === "Agent") return <AgentDashboard />;
  if (me.role === "Office") return <OfficeDashboard />;
  return <AdminDashboard />;
}
