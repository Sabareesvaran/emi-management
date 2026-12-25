"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";

/* Entry point: send the visitor to the dashboard or the login screen. */
export default function Home() {
  const router = useRouter();
  const uid = useStore((s) => s.session.userId);
  useEffect(() => { router.replace(uid ? "/dashboard" : "/login"); }, [uid, router]);
  return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading…</div>;
}
