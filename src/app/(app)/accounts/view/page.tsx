"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AccountDetail } from "@/features/accounts/AccountDetail";

function View() {
  const id = useSearchParams().get("id") || "";
  return <AccountDetail key={id} id={id} />;
}
export default function Page() {
  return <Suspense><View /></Suspense>;
}
