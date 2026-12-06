# SURAKSHA — Care Beyond Crisis (India Edition)

**Healthcare-First Disaster Response & Coordination Ecosystem**  
*Move from mapping disaster events to understanding healthcare dependencies, preventing treatment interruptions and coordinating verified human response anywhere in India.*

## Four Flagship Modules

1. **CareGraph — Healthcare Dependency Intelligence**  
   Evaluates downstream hospital vulnerabilities for any Indian city, district, state, or village by joining official NDMA SACHET CAP alerts, ephemeral Google Places medical discovery (strictly labeled **Capacity Unknown** until confirmed), CSV/Excel district hospital imports, and staff-verified oxygen/power/dialysis dependency records.
2. **CareClock — Prevent Treatment Interruptions**  
   Tracks clinician-entered continuity deadlines across dialysis, oxygen dependency, insulin cold-chain, maternal care, and critical post-op care with transparent rule-based CareClock alerts and audit history. Restricted to authenticated Hospital Staff, Hospital In-charges, and District Coordinators.
3. **RescueTrack — Citizen-Visible Rescue & Dispatch**  
   30-second mobile-first intake with IndexedDB (`suraksha_offline_db`) offline queuing, idempotent `clientTempId` sync, automated duplicate/spam proximity hints, 108/ambulance/medical dispatch, and private citizen lookup via Reference + Secret Claim Code.
4. **FamilyLink — Verified Family Reunification**  
   Privacy-masked missing-person and rescued-person dossiers with non-authoritative candidate suggestions, mandatory human identity verification gates, and consent-controlled family notification.

*Suraksha-Mesh operates purely as a supporting offline PWA + IndexedDB resilience layer—not a fifth module.*

---

## India Data Sources & Honest Boundaries

| Source | Status | What Is Integrated & Real Limitations |
|---|---|---|
| **NDMA SACHET CAP Feed** (`sachet.ndma.gov.in`) | Live JSON + SQLite snapshot fallback | Live Common Alerting Protocol (CAP) alerts matched geographically to any selected Indian incident radius. If temporarily unreachable, cached SQLite snapshots are explicitly labeled `Stale`. |
| **Google Maps Platform** (`Maps JS`, `Places API New`, `Routes API`) | Live client-side with `region=IN` | Ephemeral discovery of Indian hospitals/clinics (`Place.searchNearby`) and road distance estimates. **Places listings never fabricate ICU beds, oxygen hours, or operational readiness.** |
| **IMD** (`mausam.imd.gov.in`) | `Not connected` / IP-whitelist restricted | Meteorological warning JSON endpoints return `401 IP whitelisting required` for unapproved hosts. Labeled honestly; never simulated. |
| **CWC Flood Forecast & ISRO Bhuvan** | `Unavailable` / restricted | National telemetry feeds require departmental credentials or host whitelisting. |
| **State SDMAs & District Hospital Rosters** | Staff-verified / CSV import | Supported via verified CSV/XLSX bulk import (`FacilityImportModal`), marking unverified rows `Unverified` until Hospital In-charge / Coordinator sign-off. |

---

## Environment Configuration

Copy `.env.example` to `.env` or set secrets via your host/AI Studio UI:

- `VITE_GOOGLE_MAPS_API_KEY`: Browser Google Maps Platform key (`Maps JavaScript API`, `Places API (New)`, `Routes API` enabled). Restrict the key to HTTP referrers and these 3 APIs in Google Cloud Console before public deployment. If exhausted under a free/demo quota (Case A), the app automatically activates manual Indian search, coordinate pins, and offline directory fallback.
- `SURAKSHA_ADMIN_PASSCODE` *(optional)*: Optional environment passcode gate for claiming the initial System Administrator account.
- `SMS_PROVIDER` (`twilio`), `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `WHATSAPP_*` *(optional)*: Server-side credentials for live SMS/WhatsApp dispatch alerts. When absent, SURAKSHA reports `"Notification service not connected"`.
- `SURAKSHA_DB_PATH` *(optional)*: Override SQLite database path (defaults to `data/suraksha.db`).

---

## Persistence & Deployment Notes

- **Database**: Node built-in `node:sqlite` (`DatabaseSync`) with WAL mode (`data/suraksha.db`). System Administrators can export a WAL-checkpointed `.db` backup anytime from **Governance & Backup** (`/api/admin/backup`).
- **Ephemeral Hosting Warning**: Free ephemeral container hosts wipe local filesystems on redeploy. Attach a persistent volume pointing to `SURAKSHA_DB_PATH` or schedule regular `.db` exports in production.
- **PWA & Offline Mode**: Built with `vite-plugin-pwa` (Workbox `NetworkFirst` caching for GET APIs and app shell). Citizen rescue requests submitted offline queue in IndexedDB and sync automatically when online.

---

## Local Verification

```bash
npm install
npm run lint
npm run build
npm run dev
```
