import type { Metadata } from "next";
import HospitalDemo from "./HospitalDemo";
import "./hospital.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Hospital parking demo",
  robots: { index: false, follow: false },
  description: "A synthetic, browser-only demonstration of plate-based hospital parking permits.",
};

export default function HospitalDemoPage() {
  return <HospitalDemo initialNow={new Date().toISOString()} />;
}
