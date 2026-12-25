import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { RouteProgress } from "@/components/layout/RouteProgress";

const appFont = Plus_Jakarta_Sans({ variable: "--font-app", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });

export const metadata: Metadata = {
  title: "Home Appliance EMI Management System",
  description: "Customers, areas, collection agents, EMI accounts and collections for a home appliance business.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${appFont.variable} h-full antialiased`}>
      <body className="min-h-full">
        <RouteProgress />
        {children}
      </body>
    </html>
  );
}
