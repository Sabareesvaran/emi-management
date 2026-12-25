"use client";
import { useParams } from "next/navigation";
import { ReceiptView } from "@/features/receipts/ReceiptView";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <ReceiptView id={decodeURIComponent(id)} />;
}
