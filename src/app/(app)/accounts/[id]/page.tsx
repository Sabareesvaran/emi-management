"use client";
import { useParams } from "next/navigation";
import { AccountDetail } from "@/features/accounts/AccountDetail";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <AccountDetail key={id} id={decodeURIComponent(id)} />;
}
