"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AreaForm } from "@/features/areas/AreaForm";

function View() {
  const id = useSearchParams().get("id") || "";
  return <AreaForm key={id} id={id} />;
}
export default function Page() {
  return <Suspense><View /></Suspense>;
}
