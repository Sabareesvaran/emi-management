"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { CollectionPage } from "@/features/collection/CollectionPage";

function Keyed() {
  // remount when the pre-selected account/area changes
  const sp = useSearchParams();
  return <CollectionPage key={sp.toString()} />;
}
export default function Page() {
  return <Suspense><Keyed /></Suspense>;
}
