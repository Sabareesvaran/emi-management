import { Suspense } from "react";
import { PlanForm } from "@/features/plans/PlanForm";

export default function Page() {
  return <Suspense><PlanForm /></Suspense>;
}
