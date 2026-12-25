"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { CustomerProfile } from "@/features/customers/CustomerProfile";

function View() {
  const id = useSearchParams().get("id") || "";
  return <CustomerProfile key={id} id={id} />;
}
export default function Page() {
  return <Suspense><View /></Suspense>;
}
