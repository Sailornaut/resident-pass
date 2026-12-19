import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "ResidentPass",
    template: "%s · ResidentPass",
  },
  description:
    "Issue, print and verify temporary parking passes for residential communities, venues and events.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
        <p className="no-print pointer-events-none py-3 text-center select-none text-xs font-medium text-slate-600">
          ResidentPass by TrafficScout
        </p>
      </body>
    </html>
  );
}
