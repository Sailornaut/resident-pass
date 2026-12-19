import Link from "next/link";
import { requireOwner } from "@/server/services/platform";
import "./platform.css";

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const { ctx } = await requireOwner();
  return (
    <div className="operations">
      <header className="op-top">
        <div className="op-wrap flex flex-wrap items-center justify-between gap-3 py-4">
          <Link
            href="/platform/communities"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight"
          >
            <span className="rounded-xl bg-[#1549d3] px-2 py-1.5 font-mono text-base text-white">
              RP
            </span>
            ResidentPass
          </Link>
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-slate-600 sm:inline">{ctx.profile?.email}</span>
            <span className="hidden rounded-md bg-blue-50 px-2.5 py-1 font-semibold text-blue-800 sm:inline">
              Owner
            </span>
            <form action="/auth/sign-out" method="post">
              <button className="op-btn">Sign out</button>
            </form>
          </div>
        </div>
      </header>
      <main className="op-wrap pb-16 pt-8 sm:pt-11">{children}</main>
    </div>
  );
}
