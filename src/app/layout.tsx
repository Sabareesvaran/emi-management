import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { RouteProgress } from "@/components/layout/RouteProgress";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Home Appliance EMI Management System",
  description: "Customers, areas, collection agents, EMI accounts and collections for a home appliance business.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full">
        <RouteProgress />
        {children}
      </body>
    </html>
  );
}
