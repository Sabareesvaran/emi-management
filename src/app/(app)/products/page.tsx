import { Suspense } from "react";
import { ProductsPage } from "@/features/products/ProductsPage";

export default function Page() {
  return <Suspense><ProductsPage /></Suspense>;
}
