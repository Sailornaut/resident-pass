import type { Community } from "@/lib/db/types";

export type Site = Community & {
  units: { count: number }[];
};

export interface ParkingEvent {
  id: string;
  community_id: string;
  name: string;
  lot: string;
  starts_at: string;
  ends_at: string;
  accepting: boolean;
  capacity: number;
  parking_passes: { count: number }[];
}

export function eventStatus(event: ParkingEvent, now: number) {
  if (Date.parse(event.ends_at) <= now) return "Ended";
  if (!event.accepting) return "Paused";
  if ((event.parking_passes[0]?.count ?? 0) >= event.capacity) return "Full";
  return Date.parse(event.starts_at) > now ? "Upcoming" : "Live";
}
