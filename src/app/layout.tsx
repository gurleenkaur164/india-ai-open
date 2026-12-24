import type { Metadata } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import "./globals.css";

const display = Bricolage_Grotesque({ subsets: ["latin"], weight: ["500", "700", "800"], display: "swap" });
const body = Figtree({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap" });

export const metadata: Metadata = {
  title: "Twiggy Genie",
  description: "Order food from Twiggy by just saying what you feel like eating.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={body.className}>
        <style>{`.display{font-family:${display.style.fontFamily}}`}</style>
        {children}
      </body>
    </html>
  );
}
