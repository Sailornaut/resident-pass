## Hospital plate-based demo

An isolated, interactive hospital parking walkthrough is available at
`/demo/hospital` on the demo branch. No Supabase project or real parking
records are used by this route.

```bash
npm ci
npm run dev
# Open http://localhost:3000/demo/hospital
```

The fictional Cedar Ridge Medical Center contains a visitor garage, staff lot,
and service lot. Issue a visitor, patient, staff, or contractor permit using a
synthetic plate and issuing jurisdiction. The permit is recognized by manual
plate verification within its validity window and assigned parking area.
Search permits, revoke access, and review session activity. Reset the demo to
reload initial sample data.

Try:

| Plate | Jurisdiction | Parking area | Expected result |
|---|---|---|---|
| DEMO101 | VA | Visitor Garage | Authorized |
| DEMO202 | VA | Visitor Garage | Wrong parking area |
| DEMO505 | VA | Visitor Garage | Expired |
| DEMO606 | VA | Staff Lot | Not yet valid |
| DEMO707 | VA | Visitor Garage | Revoked |
| DEMO999 | VA | Visitor Garage | No permit found |

The demo has no production DB access, credentials, patient names, medical
information, real camera integration, gates, payments, or persistent audit
storage. All interactions stay in page memory and reset on reload. Its permit
lifecycle reuses the production status calculation. For production hospital
deployment, add authenticated hospital staff/enforcement roles, tenant-scoped
plate lookup, persistent permit types/areas, audit storage and approved access
control before connecting any real data or equipment.

Deploy this branch separately as a Vercel Preview (do not merge it to main for
the sales demo). The preview branch redirects other app routes to the hospital demo, so it can build and run without Supabase credentials. Set RESIDENTPASS_HOSPITAL_DEMO=1 locally to mimic the preview routing.

For a browser smoke test, run a local server on port 3100 and execute
`node scripts/hospital-demo-smoke.mjs` (set DEMO_URL for another origin).

