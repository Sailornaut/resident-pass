"use client";

import { useEffect, useState, type FormEvent } from "react";
import { effectiveStatus } from "@/lib/parking-rules/status";
import { CHECK_LABELS, HOSPITAL, KINDS, PLATE_STATES, POLICY, ZONES, durationLabel, issuePermit, lookupPlate, parseVehicle, seedDemo, type Activity, type CheckResult, type DemoPass, type Kind, type Zone } from "@/lib/hospital-demo/model";

type View = "Overview" | "Issue permit" | "Plate verification" | "Permits" | "Activity";
const VIEWS: View[] = ["Overview", "Issue permit", "Plate verification", "Permits", "Activity"];
const ICONS = ["▦", "+", "⌕", "▤", "◷"];

const dateFormat = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const fmt = (value: string) => dateFormat.format(new Date(value));

function Plate({ plate, state }: { plate: string; state: string }) {
  return <span className="hd-plate"><small>{state}</small><strong>{plate}</strong></span>;
}
function Status({ state }: { state: keyof typeof CHECK_LABELS }) {
  return <span className={"hd-status " + state}><i />{CHECK_LABELS[state]}</span>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="hd-field"><span>{label}</span>{children}</label>;
}

export default function HospitalDemo({ initialNow }: { initialNow: string }) {
  const [now, setNow] = useState(initialNow);
  const [passes, setPasses] = useState(() => seedDemo(new Date(initialNow)));
  const [activity, setActivity] = useState<Activity[]>([]);
  const [view, setView] = useState<View>("Overview");
  const [kind, setKind] = useState<Kind>("Visitor");
  const [issuePlate, setIssuePlate] = useState("");
  const [issueState, setIssueState] = useState("VA");
  const [hours, setHours] = useState(4);
  const [startInHours, setStartInHours] = useState(0);
  const [error, setError] = useState("");
  const [issued, setIssued] = useState<DemoPass | null>(null);
  const [checkPlate, setCheckPlate] = useState("DEMO101");
  const [checkState, setCheckState] = useState("VA");
  const [checkZone, setCheckZone] = useState<Zone>("Visitor Garage");
  const [checked, setChecked] = useState<{ result: CheckResult; plate: string; state: string; zone: Zone; at: string } | null>(null);
  const [checkError, setCheckError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [pendingRevoke, setPendingRevoke] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date().toISOString()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const snapshot = new Date(now);
  const active = passes.filter(p => effectiveStatus(p, snapshot) === "active");
  const checks = activity.filter(a => a.action === "Plate checked");
  const allowed = checks.filter(a => a.result === "Authorized").length;
  const selectedPolicy = POLICY[kind];
  const issueZone = selectedPolicy.zones[0];
  const filtered = passes.filter(p => {
    const needle = search.toUpperCase().replace(/[\s-]/g, "");
    const haystack = (p.plate + " " + p.plate_state + " " + p.public_code + " " + p.kind + " " + p.zone).toUpperCase().replace(/[\s-]/g, "");
    return haystack.includes(needle) && (filter === "all" || effectiveStatus(p, snapshot) === filter);
  });

  function go(next: View) { setView(next); setPendingRevoke(null); setNotice(""); }
  function append(action: Activity["action"], plate: string, state: string, zone: Zone, result: string, at: string) {
    setActivity(prev => [{ id: crypto.randomUUID(), action, plate, state, zone, result, at }, ...prev]);
  }
  function fillCheck(plate: string, state: string, zone: Zone) {
    setCheckPlate(plate); setCheckState(state); setCheckZone(zone); setChecked(null); setCheckError(""); go("Plate verification");
  }
  function handleIssue(e: FormEvent) {
    e.preventDefault(); setError(""); setIssued(null);
    const at = new Date();
    const data = issuePermit(passes, { plate: issuePlate, state: issueState, kind, zone: issueZone, hours, startInHours }, at, crypto.randomUUID());
    if ("error" in data) { setError(data.error); return; }
    setPasses(prev => [data.pass, ...prev]); setIssued(data.pass); setIssuePlate(""); setNow(at.toISOString());
    append("Issued", data.pass.plate, data.pass.plate_state, data.pass.zone, CHECK_LABELS[effectiveStatus(data.pass, at)], at.toISOString());
  }
  function handleCheck(e: FormEvent) {
    e.preventDefault(); setCheckError(""); setChecked(null);
    const vehicle = parseVehicle(checkPlate, checkState);
    if (!vehicle) { setCheckError("Enter a valid license plate and issuing jurisdiction."); return; }
    const at = new Date();
    const result = lookupPlate(passes, vehicle.plate, vehicle.state, checkZone, at);
    setChecked({ result, plate: vehicle.plate, state: vehicle.state, zone: checkZone, at: at.toISOString() });
    setNow(at.toISOString());
    append("Plate checked", vehicle.plate, vehicle.state, checkZone, CHECK_LABELS[result.status], at.toISOString());
  }
  function revoke(pass: DemoPass) {
    const at = new Date();
    setPasses(prev => prev.map(p => p.id === pass.id ? { ...p, status: "revoked" } : p));
    setChecked(null); setPendingRevoke(null); setNotice("Permit revoked. Subsequent plate checks will no longer authorize it.");
    append("Revoked", pass.plate, pass.plate_state, pass.zone, "Revoked", at.toISOString()); setNow(at.toISOString());
  }
  function reset() {
    const at = new Date().toISOString();
    setNow(at); setPasses(seedDemo(new Date(at))); setActivity([]); setIssued(null); setChecked(null);
    setIssuePlate(""); setIssueState("VA"); setKind("Visitor"); setHours(4); setStartInHours(0);
    setCheckPlate("DEMO101"); setCheckState("VA"); setCheckZone("Visitor Garage"); setError(""); setCheckError("");
    setSearch(""); setFilter("all"); go("Overview"); setNotice("Demo reset to sample permits.");
  }
  function permitTable(rows: DemoPass[], manage = false) {
    return <div className="hd-table-scroll"><table className="hd-table"><thead><tr><th>License plate</th><th>Permit type</th><th>Parking area</th><th>Valid until (ET)</th><th>Status</th><th>Action</th></tr></thead>
      <tbody>{rows.map(p => {
        const status = effectiveStatus(p, snapshot);
        return <tr key={p.id}><td><Plate plate={p.plate} state={p.plate_state}/></td><td>{p.kind}</td><td>{p.zone}</td><td>{fmt(p.valid_until)}</td><td><Status state={status}/></td>
          <td><div className="hd-row-actions"><button className="hd-link" onClick={() => fillCheck(p.plate,p.plate_state,p.zone)}>Check</button>
            {manage && (status === "active" || status === "not_yet_valid") && <button className="hd-link danger" onClick={() => setPendingRevoke(p.id)}>Revoke</button>}</div>
            {pendingRevoke === p.id && <div className="hd-revoke"><span>Revoke this permit?</span><button className="hd-button danger" onClick={() => revoke(p)}>Confirm</button><button className="hd-link" onClick={() => setPendingRevoke(null)}>Cancel</button></div>}
          </td></tr>;
      })}{rows.length === 0 && <tr><td colSpan={6} className="hd-empty">No permits match your search.</td></tr>}</tbody></table></div>;
  }
  function activityTable(rows: Activity[]) {
    return rows.length ? <div className="hd-table-scroll"><table className="hd-table"><thead><tr><th>Time (ET)</th><th>Activity</th><th>Plate</th><th>Parking area</th><th>Result</th></tr></thead><tbody>{rows.map(a => <tr key={a.id}><td>{fmt(a.at)}</td><td>{a.action}</td><td><Plate plate={a.plate} state={a.state}/></td><td>{a.zone}</td><td>{a.result}</td></tr>)}</tbody></table></div> : <div className="hd-empty">No activity yet. Issue a permit or run a plate check to see it here.</div>;
  }

  return <div className="hd">
    <aside className="hd-sidebar">
      <div className="hd-brand"><div className="hd-logo">RP</div><div><strong>ResidentPass</strong><span>by TrafficScout</span></div></div>
      <div className="hd-site"><span className="hd-site-icon">✚</span><div><strong>{HOSPITAL}</strong><span>Hospital demo</span></div></div>
      <nav aria-label="Demo navigation">{VIEWS.map((v,i) => <button key={v} className={view === v ? "selected" : ""} aria-current={view === v ? "page" : undefined} onClick={() => go(v)}><i aria-hidden="true">{ICONS[i]}</i>{v}</button>)}</nav>
      <div className="hd-side-bottom"><span className="hd-demo-tag"><i/> Simulated environment</span><p>Fictional hospital and vehicles. Changes stay in this page session.</p><button className="hd-button hd-reset" onClick={reset}>Reset demo</button></div>
    </aside>
    <main className="hd-main">
      <div className="hd-topbar"><div><span>Parking operations</span><span className="hd-sep">/</span><strong>{view}</strong></div><div className="hd-demo-tag"><i/> Demo mode</div></div>
      <div className="hd-content">
        {notice && <p role="status" className="hd-notice">{notice}</p>}
        {view === "Overview" && <>
          <header className="hd-heading"><div><h1>Hospital parking</h1><p>Manage digital vehicle permits across your hospital campus.</p></div><button className="hd-button primary" onClick={() => go("Issue permit")}>+ Issue permit</button></header>
          <div className="hd-hero"><div><span className="hd-eyebrow">Plate-based verification</span><h2>No hangtags. No paper passes.</h2><p>Parking staff enter a license plate and jurisdiction to confirm an active permit for the selected parking area.</p><button className="hd-button light" onClick={() => fillCheck("DEMO101","VA","Visitor Garage")}>Try a plate check <span aria-hidden="true">→</span></button></div><div className="hd-hero-preview"><Plate plate="DEMO101" state="VA"/><Status state={lookupPlate(passes, "DEMO101", "VA", "Visitor Garage", snapshot).status}/><small>Sample · Visitor Garage</small></div></div>
          <div className="hd-metrics"><div><span>Active permits</span><strong>{active.length}</strong><small>Currently authorized</small></div><div><span>Parking areas</span><strong>{ZONES.length}</strong><small>Visitor, staff and service</small></div><div><span>Plate checks</span><strong>{checks.length}</strong><small>This demo session</small></div><div><span>Authorized checks</span><strong>{allowed}</strong><small>{checks.length - allowed} not authorized</small></div></div>
          <section className="hd-panel"><div className="hd-panel-head"><div><h2>Parking areas</h2><p>Active permit counts, not vehicle occupancy.</p></div></div><div className="hd-zones">{ZONES.map((zone,i) => <div key={zone}><span className="hd-zone-icon">{["P","S","V"][i]}</span><div><strong>{zone}</strong><small>{["Patients & visitors","Hospital staff","Contractors & vendors"][i]}</small></div><b>{active.filter(p=>p.zone===zone).length}</b><button className="hd-link" onClick={()=>fillCheck("", "VA", zone)}>Check plate</button></div>)}</div></section>
          <section className="hd-panel"><div className="hd-panel-head"><div><h2>Permits</h2><p>Sample permits and newly issued vehicles.</p></div><button className="hd-link" onClick={()=>go("Permits")}>View all permits →</button></div>{permitTable(passes.slice(0,5))}</section>
          <section className="hd-panel"><div className="hd-panel-head"><h2>Recent activity</h2><button className="hd-link" onClick={()=>go("Activity")}>View activity →</button></div>{activityTable(activity.slice(0,5))}</section>
        </>}
        {view === "Issue permit" && <>
          <header className="hd-heading"><div><h1>Issue a parking permit</h1><p>Register a test vehicle at the front desk or parking office.</p></div></header>
          <div className="hd-split"><section className="hd-panel hd-padded"><h2>Vehicle registration</h2><p className="hd-muted">Use fictional plates only; no names or medical information are needed.</p>
            <form className="hd-form" onSubmit={handleIssue}>
              <Field label="Permit type"><select value={kind} onChange={e=>{const k=e.target.value as Kind;setKind(k);setHours(POLICY[k].defaultDuration);setIssued(null);setError("");}}>{KINDS.map(k=><option key={k}>{k}</option>)}</select></Field>
              <Field label="Parking area"><input readOnly value={issueZone}/></Field>
              <div className="hd-form-row"><Field label="License plate"><input required maxLength={10} autoComplete="off" placeholder="DEMO909" value={issuePlate} onChange={e=>setIssuePlate(e.target.value.toUpperCase())}/></Field><Field label="State / jurisdiction"><select value={issueState} onChange={e=>setIssueState(e.target.value)}>{PLATE_STATES.map(s=><option key={s}>{s}</option>)}</select></Field></div>
              <div className="hd-form-row"><Field label="Starts"><select value={startInHours} onChange={e=>setStartInHours(Number(e.target.value))}><option value={0}>Immediately</option><option value={1}>In one hour</option><option value={24}>Tomorrow</option></select></Field><Field label="Duration"><select value={hours} onChange={e=>setHours(Number(e.target.value))}>{selectedPolicy.durations.map(h=><option key={h} value={h}>{durationLabel(h)}</option>)}</select></Field></div>
              {error && <p role="alert" className="hd-error">{error}</p>}<button className="hd-button primary" type="submit">Issue digital permit</button>
            </form></section>
            <section className="hd-panel hd-padded"><h2>{issued ? "Permit created" : "Permit preview"}</h2><p className="hd-muted">{issued ? "The vehicle is registered for the specified parking area and time window." : "The license plate and its issuing jurisdiction act as the vehicle credential."}</p><div className="hd-preview">
              <span>{HOSPITAL}</span><Plate plate={issued?.plate || issuePlate || "DEMO909"} state={issued?.plate_state || issueState}/><strong>{issued?.kind || kind} · {issued?.zone || issueZone}</strong><span>{issued ? "Valid until " + fmt(issued.valid_until) + " ET" : durationLabel(hours) + " permit"}</span>{issued ? <Status state={effectiveStatus(issued,snapshot)}/> : <span className="hd-muted">Not yet issued</span>}
            </div>{issued && <><p className="hd-muted">Reference: <b>{issued.public_code}</b></p><button className="hd-button primary" onClick={()=>fillCheck(issued.plate,issued.plate_state,issued.zone)}>Verify this vehicle →</button></>}</section>
          </div>
        </>}
        {view === "Plate verification" && <>
          <header className="hd-heading"><div><h1>Verify a license plate</h1><p>Confirm a parked vehicle has a valid permit for this location.</p></div></header>
          <div className="hd-split"><section className="hd-panel hd-padded"><h2>Manual plate lookup</h2><p className="hd-muted">Simulated enforcement station. No camera or gate hardware is connected.</p>
            <form className="hd-form" onSubmit={handleCheck}><Field label="Parking area"><select value={checkZone} onChange={e=>{setCheckZone(e.target.value as Zone);setChecked(null);}}>{ZONES.map(z=><option key={z}>{z}</option>)}</select></Field><div className="hd-form-row"><Field label="License plate"><input required maxLength={10} autoComplete="off" value={checkPlate} onChange={e=>{setCheckPlate(e.target.value.toUpperCase());setChecked(null);}} placeholder="DEMO101"/></Field><Field label="State / jurisdiction"><select value={checkState} onChange={e=>{setCheckState(e.target.value);setChecked(null);}}>{PLATE_STATES.map(s=><option key={s}>{s}</option>)}</select></Field></div>{checkError&&<p role="alert" className="hd-error">{checkError}</p>}<button className="hd-button primary" type="submit">Check vehicle</button></form>
            <div className="hd-samples"><h3>Try sample scenarios</h3>{([["Authorized","DEMO101","VA","Visitor Garage"],["Wrong area","DEMO202","VA","Visitor Garage"],["Expired","DEMO505","VA","Visitor Garage"],["Scheduled","DEMO606","VA","Staff Lot"],["Revoked","DEMO707","VA","Visitor Garage"],["Unregistered","DEMO999","VA","Visitor Garage"]] as const).map(([label,plate,state,zone])=><button key={label} className="hd-button" onClick={()=>fillCheck(plate,state,zone)}>{label} · {plate}</button>)}</div>
          </section>
          <section className="hd-panel hd-padded"><h2>Verification result</h2>{checked ? <div aria-live="polite" className={"hd-result "+(checked.result.status==="active"?"allowed":"denied")}><div className="hd-result-symbol">{checked.result.status==="active"?"✓":"!"}</div><h2>{CHECK_LABELS[checked.result.status]}</h2><Plate plate={checked.plate} state={checked.state}/><p>{checked.zone}</p>{checked.result.pass && <dl><div><dt>Permit type</dt><dd>{checked.result.pass.kind}</dd></div><div><dt>Permitted area</dt><dd>{checked.result.pass.zone}</dd></div><div><dt>Valid from (ET)</dt><dd>{fmt(checked.result.pass.valid_from)}</dd></div><div><dt>Valid until (ET)</dt><dd>{fmt(checked.result.pass.valid_until)}</dd></div></dl>}<small>Checked {fmt(checked.at)} ET · recorded in demo activity</small></div> : <div className="hd-result hd-idle"><div className="hd-result-symbol">⌕</div><strong>Ready for verification</strong><p>Enter a test plate and select Check vehicle.</p></div>}</section>
        </div></>}
        {view === "Permits" && <><header className="hd-heading"><div><h1>Parking permits</h1><p>Search registered vehicles, check validity, or revoke access.</p></div><button className="hd-button primary" onClick={()=>go("Issue permit")}>+ Issue permit</button></header><section className="hd-panel"><div className="hd-panel-head hd-filters"><Field label="Search permits"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Plate, jurisdiction, type or area"/></Field><Field label="Status"><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All statuses</option>{(["active","not_yet_valid","expired","revoked","cancelled"] as const).map(s=><option key={s} value={s}>{CHECK_LABELS[s]}</option>)}</select></Field><span className="hd-muted">{filtered.length} permits</span></div>{permitTable(filtered,true)}</section></>}
        {view === "Activity" && <><header className="hd-heading"><div><h1>Activity log</h1><p>Review issuance, license-plate verification and permit revocation during this page session.</p></div><button className="hd-button" onClick={()=>go("Plate verification")}>Check a vehicle →</button></header><section className="hd-panel"><div className="hd-panel-head"><h2>Session activity</h2><span className="hd-muted">{activity.length} events</span></div>{activityTable(activity)}</section></>}
      </div>
    </main>
  </div>;
}
