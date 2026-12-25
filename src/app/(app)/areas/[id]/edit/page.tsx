"use client";
import { useParams } from "next/navigation";
import { AreaForm } from "@/features/areas/AreaForm";

export default function EditAreaPage() {
  const { id } = useParams<{ id: string }>();
  return <AreaForm id={id} />;
}
