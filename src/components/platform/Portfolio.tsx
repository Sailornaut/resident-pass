"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { manageParking, openSite } from "@/server/actions/platform-actions";
import { eventStatus, type ParkingEvent, type Site } from "@/lib/platform";
import { formatValidityWindow } from "@/lib/format";

const zones = Intl.supportedValuesOf("timeZone");
const art = {
  building: "M3 21h18M5 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17m0-12h4v12M9 7h3M9 11h3M9 21v-5h3v5",
  event:
    "M7 2v4M17 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2M8 15l3 3 5-5",
  ticket: "M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4zM14 5v2m0 4v2m0 4v2",
  inbox: "M3 13l4-9h10l4 9v6H3zM3 13h5l2 3h4l2-3h5",
  pin: "M12 22s8-8 8-13a8 8 0 1 0-16 0c0 5 8 13 8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
};

function Icon({ name }: { name: keyof typeof art }) {
  return (
    <span className="op-icon">
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={art[name]} />
      </svg>
    </span>
  );
}

interface Props {
  sites: Site[];
  events: ParkingEvent[];
  requests: number;
  active: number;
  now: number;
  managed: string[];
}

type Editor = { type: "site" | "edit-site" | "event"; site?: Site };

export function Portfolio({ sites, events, requests, active, now, managed }: Props) {
  const [showEvents, setShowEvents] = useState(false);
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [notice, setNotice] = useState("");
  const byId = new Map(sites.map((site) => [site.id, site]));
  const matches = (s: string) => s.toLowerCase().includes(search.trim().toLowerCase());
  const filteredSites = sites.filter((s) => matches(s.name + " " + s.slug));
  const filteredEvents = events.filter((e) =>
    matches([e.name, e.lot, byId.get(e.community_id)?.name].join(" ")),
  );
  const stats = [
    ["Sites", sites.length, "building"],
    ["Events ahead or live", events.filter((e) => Date.parse(e.ends_at) > now).length, "event"],
    ["Valid passes now", active, "ticket"],
    ["Pending requests", requests, "inbox"],
  ] as const;
  const available = sites.filter((s) => s.status === "active");
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-5">
        <div>
          <h1>Parking operations</h1>
          <p className="muted mt-2">Manage communities, venues and event parking.</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button className="op-btn" onClick={() => setEditor({ type: "site" })}>
            + Add site
          </button>
          <button className="op-btn primary" onClick={() => setEditor({ type: "event" })}>
            + New event
          </button>
        </div>
      </div>
      <div className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([label, value, icon]) => (
          <div key={label} className="op-panel flex items-center justify-between gap-2 p-4 sm:p-5">
            <div>
              <p className="text-sm font-medium text-slate-600">{label}</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
            </div>
            <div className="hidden sm:block">
              <Icon name={icon} />
            </div>
          </div>
        ))}
      </div>
      {notice && (
        <p className="mt-5 text-sm font-medium text-emerald-800" role="status">
          {notice}
        </p>
      )}
      <section className="op-panel mt-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 pt-4 sm:pb-3">
          <div className="flex gap-6">
            {["Sites", "Events"].map((label, i) => (
              <button
                key={label}
                className="op-tab"
                aria-pressed={showEvents === Boolean(i)}
                onClick={() => {
                  setShowEvents(Boolean(i));
                  setSearch("");
                }}
              >
                {label} <span className="ml-1.5 text-xs">{i ? events.length : sites.length}</span>
              </button>
            ))}
          </div>
          <div className="w-full pb-3 sm:w-64 sm:pb-0">
            <input
              aria-label="Search"
              type="search"
              placeholder={showEvents ? "Search events or lots" : "Search sites"}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        {showEvents
          ? filteredEvents.map((event) => {
              const site = byId.get(event.community_id);
              const status =
                site && site.status !== "active" && Date.parse(event.ends_at) > now
                  ? "Site inactive"
                  : eventStatus(event, now);
              return (
                <div className="op-row" key={event.id}>
                  <div className="flex items-start gap-3">
                    <Icon name="event" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <strong>{event.name}</strong>
                        <span className="op-pill blue">{status}</span>
                        {site?.is_test && <span className="op-pill test">Test</span>}
                      </div>
                      <p className="muted mt-1">
                        {site?.name} · {event.lot}
                      </p>
                      <p className="muted">
                        {formatValidityWindow(event.starts_at, event.ends_at, site?.timezone)}
                      </p>
                    </div>
                  </div>
                  <div className="op-controls flex items-center gap-4">
                    <span className="muted">
                      {event.parking_passes[0]?.count ?? 0} / {event.capacity} issued
                    </span>
                    <Link className="op-btn" href={"/platform/events/" + event.id}>
                      Manage event
                    </Link>
                  </div>
                </div>
              );
            })
          : filteredSites.map((site) => (
              <div className="op-row" key={site.id}>
                <div className="flex items-center gap-3">
                  <Icon name={site.site_type === "venue" ? "pin" : "building"} />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="break-words">{site.name}</strong>
                      {site.is_test && <span className="op-pill test">Test</span>}
                      <span className={site.status === "active" ? "op-pill good" : "op-pill"}>
                        {site.status}
                      </span>
                    </div>
                    <p className="muted mt-1">
                      {site.site_type === "community"
                        ? (site.units[0]?.count ?? 0) + " units"
                        : "Venue"}{" "}
                      · {site.timezone.replaceAll("_", " ")}
                    </p>
                  </div>
                </div>
                <div className="op-controls flex gap-2">
                  <button className="op-btn" onClick={() => setEditor({ type: "edit-site", site })}>
                    Edit
                  </button>
                  {managed.includes(site.id) && (
                    <form action={openSite}>
                      <input type="hidden" name="site" value={site.id} />
                      <button className="op-btn" aria-label={"Open " + site.name}>
                        Open site →
                      </button>
                    </form>
                  )}
                </div>
              </div>
            ))}
        {!(showEvents ? filteredEvents.length : filteredSites.length) && (
          <p className="muted px-5 py-12 text-center">
            {search
              ? "No matching results."
              : showEvents
                ? "No events scheduled. Select New event to reserve a parking lot and time."
                : "Add your first site to start issuing passes."}
          </p>
        )}
      </section>
      <p className="muted mt-4">
        Totals include test activity. Only active residential communities appear on public account
        requests. Test sites stay private.
      </p>
      {editor && (
        <EditorDialog
          editor={editor}
          sites={available}
          close={(message) => {
            if (message) {
              setNotice(message);
              setSearch("");
              setShowEvents(false);
            }
            setEditor(null);
          }}
        />
      )}
    </>
  );
}

function EditorDialog({
  editor,
  sites,
  close,
}: {
  editor: Editor;
  sites: Site[];
  close: (message?: string) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [state, action, busy] = useActionState(manageParking, {});
  const [siteId, setSiteId] = useState(sites.length === 1 ? sites[0].id : "");
  const [name, setName] = useState(editor.site?.name ?? "");
  const [slug, setSlug] = useState(editor.site?.slug ?? "");
  const [manual, setManual] = useState(Boolean(editor.site));
  const router = useRouter();
  const event = editor.type === "event";
  const site = editor.site;
  const [values, setValues] = useState<Record<string, string>>({});
  const zone = sites.find((s) => s.id === siteId)?.timezone;
  useEffect(() => {
    modal.current?.showModal();
  }, []);
  useEffect(() => {
    if (state.ok) {
      router.refresh();
      close(state.ok);
    }
  }, [state.ok, close, router]);
  return (
    <dialog className="op-dialog" ref={modal} onCancel={() => close()} aria-labelledby="editor-title">
      <div className="flex items-center justify-between">
        <h2 id="editor-title">{event ? "New parking event" : site ? "Edit site" : "Add a site"}</h2>
        <button className="op-btn" onClick={() => close()} aria-label="Close">
          ✕
        </button>
      </div>
      {event && !sites.length ? (
        <p className="mt-5">Add or activate a site before scheduling an event.</p>
      ) : (
        <form
          className="mt-5 grid gap-4"
          action={action}
          onChange={(e) => {
            const field = e.target;
            if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement)) return;
            setValues((v) => ({ ...v, [field.name]: field.value }));
          }}
        >
          <input type="hidden" name="action" value={editor.type} />
          {site && <input type="hidden" name="id" value={site.id} />}
          {event ? (
            <>
              <label className="op-field">
                Site
                <select
                  name="community_id"
                  required
                  value={siteId}
                  onChange={(e) => setSiteId(e.target.value)}
                >
                  <option value="">Select a site</option>
                  {sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="op-field">
                Event name
                <input name="name" minLength={2} maxLength={100} required defaultValue={values.name} />
              </label>
              <label className="op-field">
                Parking lot or entrance
                <input name="lot" maxLength={100} required defaultValue={values.lot} />
              </label>
              <label className="op-field">
                Vehicle capacity
                <input
                  name="capacity"
                  type="number"
                  min="1"
                  max="100000"
                  required
                  defaultValue={values.capacity}
                />
              </label>
              <p className="muted">Parking hours use {zone ?? "the selected site’s local time"}.</p>
              <label className="op-field">
                Starts
                <input
                  type="datetime-local"
                  name="starts_at"
                  required
                  defaultValue={values.starts_at}
                />
              </label>
              <label className="op-field">
                Ends
                <input type="datetime-local" name="ends_at" required defaultValue={values.ends_at} />
              </label>
            </>
          ) : (
            <>
              {site ? (
                <input type="hidden" name="site_type" value={site.site_type} />
              ) : (
                <label className="op-field">
                  Site type
                  <select name="site_type" defaultValue={values.site_type}>
                    <option value="community">Apartment or residential community</option>
                    <option value="venue">Venue or event location</option>
                  </select>
                </label>
              )}
              <label className="op-field">
                Site name
                <input
                  name="name"
                  minLength={2}
                  maxLength={100}
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!manual)
                      setSlug(
                        e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9]+/g, "-")
                          .replace(/^-|-$/g, "")
                          .slice(0, 50),
                      );
                  }}
                />
              </label>
              <label className="op-field">
                URL slug
                <input
                  name="slug"
                  required
                  pattern="[a-z0-9\-]+"
                  maxLength={50}
                  value={slug}
                  onChange={(e) => {
                    setManual(true);
                    setSlug(e.target.value);
                  }}
                />
              </label>
              <label className="op-field">
                Time zone
                <select
                  name="timezone"
                  defaultValue={values.timezone ?? site?.timezone ?? "America/New_York"}
                >
                  {Array.from(new Set([...(site ? [site.timezone] : []), ...zones, "UTC"])).map((z) => (
                    <option key={z}>{z}</option>
                  ))}
                </select>
              </label>
              {site && (
                <label className="op-field">
                  Status
                  <select name="status" defaultValue={values.status ?? site.status}>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </label>
              )}
              <p className="muted">
                {site
                  ? "Pausing a site stops new issuance. Existing passes retain their original hours."
                  : "Residential sites are listed on the request form. Venues stay private."}
              </p>
            </>
          )}
          {state.error && (
            <p role="alert" className="text-sm text-red-800">
              {state.error}
            </p>
          )}
          <button className="op-btn primary" disabled={busy}>
            {busy ? "Saving…" : event ? "Schedule event" : site ? "Save changes" : "Create site"}
          </button>
        </form>
      )}
    </dialog>
  );
}
