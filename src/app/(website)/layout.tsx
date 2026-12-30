import type { Metadata } from "next";
import { Lora, Poppins } from "next/font/google";
import type { ReactNode } from "react";
import { getWebsiteContent } from "@/components/website/data/contentAdapter";
import { FloatingWhatsApp } from "@/components/website/FloatingWhatsApp";
import "./website.css";

const lora = Lora({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-kavis-serif",
  display: "swap",
});

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  variable: "--font-kavis-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "KAVI'S Construction and Renovation",
  description:
    "Home renovation, bathroom renovation, kitchen renovation, waterproofing, and full house renovation by KAVI'S Construction and Renovation.",
};

export default async function WebsiteLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { site } = await getWebsiteContent();

  return (
    <div
      className={`kavis-website ${lora.variable} ${poppins.variable} flex min-h-full flex-1 flex-col`}
    >
      {children}
      <FloatingWhatsApp phone={site.contactPhone} />
    </div>
  );
}
