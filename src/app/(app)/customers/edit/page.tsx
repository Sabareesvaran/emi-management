"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { CustomerForm } from "@/features/customers/CustomerForm";

function View() {
  const id = useSearchParams().get("id") || "";
  return <CustomerForm key={id} id={id} />;
}
export default function Page() {
  return <Suspense><View /></Suspense>;
}
