"use client";
import { useParams } from "next/navigation";
import { CustomerProfile } from "@/features/customers/CustomerProfile";

export default function CustomerPage() {
  const { id } = useParams<{ id: string }>();
  return <CustomerProfile id={id} />;
}
