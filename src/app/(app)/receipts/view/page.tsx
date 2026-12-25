"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ReceiptView } from "@/features/receipts/ReceiptView";

function View() {
  const id = useSearchParams().get("id") || "";
  return <ReceiptView key={id} id={id} />;
}
export default function Page() {
  return <Suspense><View /></Suspense>;
}
