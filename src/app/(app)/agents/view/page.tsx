import { Suspense } from "react";
import { AgentDetail } from "@/features/agents/AgentDetail";

export default function Page() {
  return <Suspense><AgentDetail /></Suspense>;
}
