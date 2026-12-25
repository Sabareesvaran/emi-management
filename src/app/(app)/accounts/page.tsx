"use client";
import { Suspense } from "react";
import { AccountsList } from "@/features/accounts/AccountsList";

export default function Page() {
  return <Suspense><AccountsList /></Suspense>;
}
