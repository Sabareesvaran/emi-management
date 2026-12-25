import { Suspense } from "react";
import { OverduePage } from "@/features/overdue/OverduePage";

export default function Page() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading…</div>}>
      <OverduePage />
    </Suspense>
  );
}
