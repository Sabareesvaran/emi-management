"use client";
import { Suspense } from "react";
import { NewAccountWizard } from "@/features/accounts/NewAccountWizard";

export default function Page() {
  return <Suspense><NewAccountWizard /></Suspense>;
}
