import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwner } from "@/server/services/platform";
import { effectiveStatus } from "@/lib/parking-rules/status";
import { generateQrDataUrl } from "@/lib/qr";
import { PrintablePass } from "@/components/parking-pass/PrintablePass";
import { PrintButton } from "@/components/parking-pass/PrintButton";

export default async function EventPrint({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await requireOwner();
  const { data: pass } = await db
    .from("parking_passes")
    .select("*,communities!inner(name,timezone,is_test),parking_events!inner(name,lot)")
    .eq("id", (await params).id)
    .not("event_id", "is", null)
    .maybeSingle();
  if (!pass) notFound();
  const status = effectiveStatus(pass);
  const printable = status === "active" || status === "not_yet_valid";
  return (
    <div className="mx-auto max-w-xl">
      <div className="no-print mb-5 flex items-center justify-between">
        <Link href={"/platform/events/" + pass.event_id}>← Event</Link>
        {printable && <PrintButton />}
      </div>
      {printable ? (
        <PrintablePass
          pass={pass}
          timezone={pass.communities.timezone}
          qrDataUrl={await generateQrDataUrl(pass.public_code)}
          communityName={[
            pass.communities.is_test ? "TEST ONLY" : "",
            pass.communities.name,
            pass.parking_events.name,
            pass.parking_events.lot,
          ]
            .filter(Boolean)
            .join(" · ")}
        />
      ) : (
        <p>This pass is {status}. No permit is available.</p>
      )}
    </div>
  );
}
