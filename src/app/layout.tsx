import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Clientbase — WorkshopMax sales funnel",
  description: "Find prospects, send tracked whitepapers, watch the funnel.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="border-b bg-white">
          <div className="mx-auto max-w-6xl px-6 py-4 flex items-center gap-8">
            <Link href="/" className="text-xl font-bold">
              Client<span className="text-primary">base</span>
            </Link>
            <nav className="flex gap-5 text-sm font-medium text-stone-600">
              <Link href="/" className="hover:text-primary">Funnel</Link>
              <Link href="/leads" className="hover:text-primary">Leads</Link>
              <Link href="/campaigns" className="hover:text-primary">Campaigns</Link>
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
      </body>
    </html>
  );
}
