import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { createServer as createViteServer } from 'vite';
import type {
  CommandCenterOverviewPayload,
  CreateCareClockRecordInput,
  CreateFacilityDependencyInput,
  CreateFamilyLinkCaseInput,
  CreateIncidentInput,
  CreateRescueRequestInput,
  CreateRescueUnitInput,
  CreateRoadDisruptionInput,
  FacilityImportRowPreview,
  FacilityMapPoint,
  FamilyLinkCandidateSuggestion,
  FamilyLinkStatus,
  FamilyWelfareUiStage,
  HospitalDirectoryCardItem,
  HospitalOverviewPayload,
  LiveHazardObservationRecord,
  RadiusOptionKm,
  RequestStatus,
  ResolvedLocationResult,
  RoadAwareAssistancePayload,
  RoadDisruption,
  RoadDisruptionSeverity,
  RoadDisruptionVerificationStatus,
  SituationCwcStationTrend,
  SituationEarthquakeItem,
  SituationFamilyItem,
  SituationReportPayload,
  SituationRescueItem,
  StaffUser,
  Top10ActionState,
  UserRole,
} from './src/types/suraksha';
import { INDIA_MANUAL_PRESETS } from './src/data/indianHelplines';
import {
  ALL_INDIAN_STATES,
  STATE_DISTRICT_DIRECTORY,
  isValidIndiaCoordinate,
} from './src/data/indianStatesDistricts';
import { validateAndPreviewFacilityRows } from './server/facilityImportValidation';
import {
  acknowledgeTop10Item,
  authenticateStaffUser,
  clearTrainingData,
  confirmWorkflowDispatch,
  createCareClockRecord,
  createDatabaseBackupFile,
  createDemoCoordinatorSession,
  createDemoRoleSession,
  createFacilityDependency,
  createFamilyCase,
  createIncident,
  createInitialAdmin,
  createInitialPortalAccount,
  createRescueRequest,
  createRescueUnit,
  createRoadDisruption,
  escalateRescueRequest,
  getCareClockRecordById,
  getDb,
  getEntityIncidentId,
  getIncidentById,
  getRescueRequestById,
  getRoadDisruptionById,
  hasInitialAdmin,
  hasInitialHospitalStaff,
  hasInitialRescueAdmin,
  insertNotificationLog,
  isCareClockRecordForUser,
  isDemoCoordinatorUser,
  isDemoUser,
  isHospitalRecordForUser,
  isLocationInRescueAdminRegion,
  isNationalScopeUser,
  acknowledgeHospitalReferral,
  listCareClockRecords,
  listFacilityDependencies,
  listFamilyCasesForStaff,
  listHospitalIncomingReferrals,
  listIncidents,
  listOperationalFacilities,
  listRescueRequestsForStaff,
  listRescueUnits,
  listRoadDisruptions,
  listStaffUsers,
  logAuditEvent,
  recordTop10Action,
  registerStaffUser,
  revokeAllDemoSessions,
  revokeStaffSession,
  trackFamilyCaseByCitizenCode,
  trackRescueRequestByCitizenCode,
  transitionFamilyCase,
  updateCareClockStatus,
  updateIncidentRadius,
  updateRescueRequestTransition,
  updateRescueUnitGps,
  updateRescueUnitStatus,
  updateRoadDisruptionStatus,
  updateStaffUserStatusOrRole,
  upsertOperationalFacility,
  verifyFacilityDependency,
  verifyOperationalFacility,
  verifyStaffSessionToken,
} from './server/db';
import {
  buildHandoverSummary,
  computeCareClockAlerts,
  computeCareClockUnitRecommendation,
  computeTop10Priorities,
  fetchIndiaSourcesPayload,
  fetchLiveHazardsBundle,
  fetchOpenMeteoForecast,
  haversineDistanceKm,
  startIndiaSourcesAutoRefresh,
} from './server/indiaAdapters';
import { dispatchChannelNotification, getNotificationChannelStatus } from './server/notificationAdapter';
import {
  fetchDisasterSourceRegistry,
  getDistrictReferenceContext,
  getSupabaseReferenceStatusSummary,
  listNhmAmbulances,
  queryCwcTelemetry,
  queryDailyHospitalCapacity,
  queryDisasterAlertArchive,
  queryExternalHealthFacilities,
  queryFacilityMapPoints,
  queryHistoricalFloodEvents,
  queryHospitalDetailByIdOrName,
  queryLiveHazardObservations,
  queryLiveWeatherForecasts,
  queryPaginatedFacilityDirectory,
  queryStateCapacityBaseline,
  querySupabaseRoadDisruptions,
} from './server/supabaseReference';
import { INDIA_TRAINING_SCENARIOS, loadIsolatedTrainingScenario } from './server/trainingScenarios';

interface ActorContext {
  user: StaffUser | null;
  role: UserRole;
  name: string;
}

declare global {
  namespace Express {
    interface Request {
      actor: ActorContext;
    }
  }
}

const PORT = Number(process.env.PORT || 3000);
const START_TIME = Date.now();

// Simple IP rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || entry.resetAt < now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

function attachActor(req: Request, _res: Response, next: NextFunction) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    const verified = verifyStaffSessionToken(token);
    if (verified) {
      req.actor = {
        user: verified.user,
        role: verified.user.role,
        name: verified.user.fullName,
      };
      return next();
    }
  }
  req.actor = { user: null, role: 'citizen', name: 'Citizen User' };
  return next();
}

function requireRoles(allowed: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.actor.user || !allowed.includes(req.actor.role)) {
      return res.status(403).json({
        error: `Authorisation required (${allowed.join(', ')}). Sign in with an activated staff account.`,
      });
    }
    return next();
  };
}

function isDemoSessionActor(req: Request): boolean {
  return isDemoUser(req.actor.user) || isDemoCoordinatorUser(req.actor.user);
}

function resolveDemoTrainingIncidentId(req: Request, candidateId?: string | null): string | null {
  if (!isDemoSessionActor(req)) return null;
  if (candidateId && candidateId.startsWith('TRN-')) {
    const inc = getIncidentById(candidateId);
    if (inc?.isTraining) return inc.id;
  }
  const activeTraining = listIncidents(true).find((i) => i.isTraining);
  return activeTraining?.id ?? null;
}

function rejectDemoWriteOutsideTraining(req: Request, res: Response, incidentId?: string | null): boolean {
  if (!isDemoSessionActor(req)) return false;
  const inc = incidentId ? getIncidentById(incidentId) : null;
  if (!incidentId || !incidentId.startsWith('TRN-') || !inc?.isTraining) {
    res.status(403).json({
      error: 'Demo Coordinator session is strictly isolated to Simulated Training scenarios and cannot alter live operational records.',
    });
    return true;
  }
  return false;
}

function rejectDemoEntityWriteOutsideTraining(
  req: Request,
  res: Response,
  table:
    | 'operational_facilities'
    | 'facility_dependencies'
    | 'careclock_records'
    | 'road_disruptions'
    | 'rescue_units'
    | 'rescue_requests'
    | 'familylink_cases',
  id: string
): boolean {
  if (!isDemoSessionActor(req)) return false;
  const incId = getEntityIncidentId(table, id);
  if (incId === undefined) {
    res.status(404).json({ error: 'Record not found.' });
    return true;
  }
  if (!incId || !incId.startsWith('TRN-')) {
    res.status(403).json({
      error: 'Demo Coordinator session cannot modify live non-training operational records.',
    });
    return true;
  }
  return false;
}

async function startServer() {
  getDb(); // Initialize SQLite schema cleanly on boot
  startIndiaSourcesAutoRefresh();

  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '6mb' }));
  app.use(attachActor);

  // ---------- Health & Auth ----------

  app.get('/api/health', (_req, res) => {
    const notif = getNotificationChannelStatus();
    res.json({
      online: true,
      databaseEngine: 'SQLite (node:sqlite WAL)',
      uptimeSeconds: Math.round((Date.now() - START_TIME) / 1000),
      timestamp: new Date().toISOString(),
      hasInitialAdmin: hasInitialAdmin(),
      smsConfigured: notif.smsConfigured,
      whatsappConfigured: notif.whatsappConfigured,
      trainingModeSupported: true,
    });
  });

  app.get('/api/auth/status', (req, res) => {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const verified = token ? verifyStaffSessionToken(token) : null;
    res.json({
      hasInitialAdmin: hasInitialAdmin(),
      hasHospitalStaff: hasInitialHospitalStaff(),
      hasRescueAdmin: hasInitialRescueAdmin(),
      authenticatedUser: verified?.user ?? null,
      activeRole: verified?.user.role ?? 'citizen',
      sessionExpiresAt: verified?.expiresAt ?? null,
      adminOverrideEnvEnabled: Boolean(process.env.SURAKSHA_ADMIN_PASSCODE),
    });
  });

  app.post('/api/auth/setup-admin', (req, res) => {
    try {
      if (hasInitialAdmin()) {
        return res.status(409).json({ error: 'Initial System Administrator is already configured.' });
      }
      const { fullName, emailOrPhone, password, organization, stateName, districtName, envPasscode } = req.body || {};
      const requiredEnv = process.env.SURAKSHA_ADMIN_PASSCODE;
      if (requiredEnv && envPasscode !== requiredEnv) {
        return res.status(403).json({ error: 'Invalid SURAKSHA_ADMIN_PASSCODE override.' });
      }
      if (!fullName || !emailOrPhone || !password || String(password).length < 8) {
        return res.status(400).json({ error: 'Full name, email/phone, and password (min 8 chars) are required.' });
      }
      const adminUser = createInitialAdmin({
        fullName: String(fullName),
        emailOrPhone: String(emailOrPhone),
        password: String(password),
        organization: String(organization || 'SURAKSHA Governance'),
        stateName: String(stateName || 'National'),
        districtName: String(districtName || 'All India'),
      });
      const authRes = authenticateStaffUser(adminUser.emailOrPhone, String(password));
      return res.status(201).json({
        user: adminUser,
        token: authRes?.token,
        expiresAt: authRes?.expiresAt,
      });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Admin setup failed.' });
    }
  });

  app.post('/api/auth/setup-portal', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`setup-portal:${ip}`, 10, 5 * 60_000)) {
      return res.status(429).json({ error: 'Too many setup attempts. Please wait a few minutes.' });
    }
    try {
      const {
        role: portalRole,
        fullName,
        emailOrPhone,
        password,
        organization,
        hospitalFacilityId,
        stateName,
        districtName,
        envPasscode,
      } = req.body || {};
      if (portalRole !== 'hospital_staff' && portalRole !== 'rescue_admin') {
        return res.status(400).json({ error: 'Portal setup supports hospital_staff or rescue_admin only.' });
      }
      const requiredEnv = process.env.SURAKSHA_ADMIN_PASSCODE;
      if (requiredEnv && envPasscode !== requiredEnv) {
        return res.status(403).json({ error: 'Invalid SURAKSHA_ADMIN_PASSCODE override.' });
      }
      if (!fullName || !emailOrPhone || !password || String(password).length < 8) {
        return res.status(400).json({ error: 'Full name, email/phone, and password (min 8 chars) are required.' });
      }
      if (!organization || !stateName || !districtName) {
        return res.status(400).json({
          error:
            portalRole === 'hospital_staff'
              ? 'Hospital name, state, and district are required.'
              : 'Command centre organization, assigned state, and assigned district are required.',
        });
      }
      const created = createInitialPortalAccount({
        role: portalRole,
        fullName: String(fullName),
        emailOrPhone: String(emailOrPhone),
        password: String(password),
        organization: String(organization),
        hospitalFacilityId: hospitalFacilityId ? String(hospitalFacilityId) : null,
        stateName: String(stateName),
        districtName: String(districtName),
      });
      const authRes = authenticateStaffUser(created.emailOrPhone, String(password));
      return res.status(201).json({
        user: created,
        token: authRes?.token,
        expiresAt: authRes?.expiresAt,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Portal account setup failed.';
      const code = msg.includes('already configured') ? 409 : 400;
      return res.status(code).json({ error: msg });
    }
  });

  app.post('/api/auth/register-staff', (req, res) => {
    try {
      const {
        fullName,
        emailOrPhone,
        password,
        requestedRole,
        organization,
        hospitalFacilityId,
        stateName,
        districtName,
      } = req.body || {};
      if (!fullName || !emailOrPhone || !password || String(password).length < 8) {
        return res.status(400).json({ error: 'Full name, email/phone, and password (min 8 chars) are required.' });
      }
      const user = registerStaffUser({
        fullName: String(fullName),
        emailOrPhone: String(emailOrPhone),
        password: String(password),
        requestedRole: requestedRole as UserRole,
        organization: String(organization || ''),
        hospitalFacilityId: hospitalFacilityId ? String(hospitalFacilityId) : null,
        stateName: String(stateName || ''),
        districtName: String(districtName || ''),
      });
      return res.status(201).json({
        user,
        message: 'Account registered and awaiting activation by System Administrator or District Coordinator.',
      });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`login:${ip}`, 15, 5 * 60_000)) {
      return res.status(429).json({ error: 'Too many login attempts. Wait a few minutes before retrying.' });
    }
    try {
      const { emailOrPhone, password, portal } = req.body || {};
      if (!emailOrPhone || !password) {
        return res.status(400).json({ error: 'Email/phone and password are required.' });
      }
      const session = authenticateStaffUser(String(emailOrPhone), String(password));
      if (!session) {
        return res.status(401).json({ error: 'Invalid credentials.' });
      }
      if (portal === 'hospital_staff' && session.user.role !== 'hospital_staff') {
        revokeStaffSession(session.token);
        return res.status(403).json({
          error: 'This account is not authorised for the Hospital Staff CareClock portal.',
        });
      }
      if (portal === 'rescue_admin' && session.user.role !== 'rescue_admin') {
        revokeStaffSession(session.token);
        return res.status(403).json({
          error: 'This account is not authorised for the Rescue Admin Command Center.',
        });
      }
      return res.json(session);
    } catch (err) {
      return res.status(403).json({ error: err instanceof Error ? err.message : 'Login blocked.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) {
      revokeStaffSession(auth.slice(7).trim());
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/users', requireRoles(['admin', 'coordinator']), (req, res) => {
    if (isDemoSessionActor(req)) {
      return res.status(403).json({ error: 'Demo Coordinator session cannot view live staff accounts.' });
    }
    return res.json({ users: listStaffUsers() });
  });

  app.patch('/api/auth/users/:id', requireRoles(['admin', 'coordinator']), (req, res) => {
    if (isDemoSessionActor(req)) {
      return res.status(403).json({ error: 'Demo Coordinator session cannot modify staff accounts.' });
    }
    const { status, role } = req.body || {};
    if (req.actor.role === 'coordinator' && role === 'admin') {
      return res.status(403).json({ error: 'Only a System Administrator can assign the admin role.' });
    }
    const updated = updateStaffUserStatusOrRole(
      req.params.id,
      { status, role },
      req.actor.name
    );
    if (!updated) return res.status(404).json({ error: 'User not found.' });
    logAuditEvent(req.actor.role, req.actor.name, 'staff_user', updated.id, `Updated staff user to ${updated.status} (${updated.role})`, {}, req.actor.user?.id ?? null);
    return res.json({ user: updated });
  });

  // ---------- Location Resolution (Google Geocoding Proxy + India Directory Fallback) ----------

  function normalizeResolvedState(raw: string): string {
    const clean = raw.trim();
    const lower = clean.toLowerCase();
    if (lower === 'nct of delhi' || lower === 'new delhi') return 'Delhi';
    const matched = ALL_INDIAN_STATES.find(
      (s) => s.toLowerCase().replace(/&/g, 'and') === lower.replace(/&/g, 'and')
    );
    return matched || clean;
  }

  function cleanDistrictLabel(raw: string): string {
    return raw.replace(/\s+(district|division)$/i, '').trim();
  }

  function parseGoogleGeocodeResult(
    result: {
      formatted_address?: string;
      geometry?: { location?: { lat?: number; lng?: number } };
      address_components?: Array<{ long_name: string; short_name: string; types: string[] }>;
    },
    fallbackLabel: string
  ): ResolvedLocationResult | null {
    const lat = result.geometry?.location?.lat;
    const lng = result.geometry?.location?.lng;
    if (!isValidIndiaCoordinate(lat, lng)) return null;
    const comps = result.address_components || [];
    const findType = (type: string) => comps.find((c) => c.types.includes(type))?.long_name || '';

    const rawState = findType('administrative_area_level_1');
    const stateName = normalizeResolvedState(rawState || 'India');
    const rawDistrict =
      findType('administrative_area_level_3') ||
      findType('administrative_area_level_2') ||
      findType('locality') ||
      findType('postal_town');
    const districtName = cleanDistrictLabel(rawDistrict || fallbackLabel);
    const locality =
      findType('sublocality_level_1') ||
      findType('locality') ||
      findType('postal_town') ||
      districtName ||
      fallbackLabel;
    const pincode = findType('postal_code') || null;

    return {
      locationName: locality || districtName || fallbackLabel,
      districtName: districtName || locality || fallbackLabel,
      stateName,
      lat: Number(lat),
      lng: Number(lng),
      pincode,
      formattedAddress: result.formatted_address || null,
      source: 'google_geocoding',
    };
  }

  function matchLocalIndiaPreset(query: string): ResolvedLocationResult | null {
    const qLower = query.trim().toLowerCase();
    const qClean = qLower.replace(/,?\s*india$/i, '').trim();
    const firstPart = qClean.split(',')[0].trim();

    const preset = INDIA_MANUAL_PRESETS.find((p) => {
      if (p.pincode && p.pincode === qClean) return true;
      if (p.locationName.toLowerCase() === qClean || p.locationName.toLowerCase() === firstPart) return true;
      if (p.districtName.toLowerCase() === qClean || p.districtName.toLowerCase() === firstPart) return true;
      return (p.aliases || []).some((a) => a === qClean || a === firstPart);
    });
    if (preset) {
      return {
        locationName: preset.locationName,
        districtName: preset.districtName,
        stateName: preset.stateName,
        lat: preset.lat,
        lng: preset.lng,
        pincode: preset.pincode ?? null,
        formattedAddress: `${preset.locationName}, ${preset.districtName}, ${preset.stateName}, India`,
        source: 'manual_directory',
      };
    }

    // Also try matching against STATE_DISTRICT_DIRECTORY + state-level fallback preset
    for (const [stateName, districts] of Object.entries(STATE_DISTRICT_DIRECTORY)) {
      const matchedDist = districts.find(
        (d) => d.toLowerCase() === qClean || d.toLowerCase() === firstPart
      );
      if (matchedDist) {
        const sameStatePreset = INDIA_MANUAL_PRESETS.find(
          (p) => p.stateName.toLowerCase().replace(/&/g, 'and') === stateName.toLowerCase().replace(/&/g, 'and')
        );
        if (sameStatePreset) {
          return {
            locationName: matchedDist,
            districtName: matchedDist,
            stateName,
            lat: sameStatePreset.lat,
            lng: sameStatePreset.lng,
            pincode: null,
            formattedAddress: `${matchedDist}, ${stateName}, India`,
            source: 'manual_directory',
          };
        }
      }
    }
    return null;
  }

  app.get('/api/location/resolve', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQ) {
      return res.status(400).json({ error: 'Search query (city, district, locality, or PIN code) is required.' });
    }

    const googleKey = (process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
    if (googleKey) {
      try {
        const isPin = /^\d{6}$/.test(rawQ);
        const addr = isPin ? rawQ : rawQ.toLowerCase().includes('india') ? rawQ : `${rawQ}, India`;
        const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
          addr
        )}&components=country:IN&region=in&key=${encodeURIComponent(googleKey)}`;
        const geoRes = await fetch(url, { signal: AbortSignal.timeout(5500) });
        if (geoRes.ok) {
          const data = (await geoRes.json()) as {
            status?: string;
            results?: Array<{
              formatted_address?: string;
              geometry?: { location?: { lat?: number; lng?: number } };
              address_components?: Array<{ long_name: string; short_name: string; types: string[] }>;
            }>;
          };
          if (data.status === 'OK' && Array.isArray(data.results) && data.results.length > 0) {
            const parsed = parseGoogleGeocodeResult(data.results[0], rawQ);
            if (parsed) {
              return res.json({ resolved: parsed });
            }
          }
        }
      } catch {
        // Fall through cleanly to local Indian directory & hospital centroid resolver
      }
    }

    const localMatch = matchLocalIndiaPreset(rawQ);
    if (localMatch) {
      return res.json({ resolved: localMatch });
    }

    // Fallback: look up valid geocoded hospital centroid in Supabase for that district/PIN/query
    try {
      const firstPart = rawQ.split(',')[0].trim();
      const facRes = await queryPaginatedFacilityDirectory({
        district: /^\d{6}$/.test(firstPart) ? null : firstPart,
        q: /^\d{6}$/.test(firstPart) ? firstPart : null,
        hasCoords: 'with_coords',
        page: 1,
        limit: 10,
      });
      const valid = facRes.items.find((f) => f.hasValidCoords && f.lat !== null && f.lng !== null);
      if (valid && valid.lat !== null && valid.lng !== null) {
        return res.json({
          resolved: {
            locationName: firstPart,
            districtName: valid.districtName || firstPart,
            stateName: valid.stateName || 'India',
            lat: valid.lat,
            lng: valid.lng,
            pincode: /^\d{6}$/.test(firstPart) ? firstPart : valid.pincode ?? null,
            formattedAddress: `${valid.districtName}, ${valid.stateName}, India`,
            source: 'manual_directory',
          } satisfies ResolvedLocationResult,
        });
      }
    } catch {
      // ignore fallback error
    }

    return res.status(404).json({
      error: `Could not locate "${rawQ}" in India. Try adding district/state name or choose from State & District selectors.`,
    });
  });

  app.post('/api/location/reverse', async (req, res) => {
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    if (!isValidIndiaCoordinate(lat, lng)) {
      return res.status(400).json({ error: 'Valid coordinates inside India are required.' });
    }

    const googleKey = (process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
    if (googleKey) {
      try {
        const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${encodeURIComponent(
          googleKey
        )}`;
        const geoRes = await fetch(url, { signal: AbortSignal.timeout(5500) });
        if (geoRes.ok) {
          const data = (await geoRes.json()) as {
            status?: string;
            results?: Array<{
              formatted_address?: string;
              geometry?: { location?: { lat?: number; lng?: number } };
              address_components?: Array<{ long_name: string; short_name: string; types: string[] }>;
            }>;
          };
          if (data.status === 'OK' && Array.isArray(data.results) && data.results.length > 0) {
            const parsed = parseGoogleGeocodeResult(data.results[0], 'Current Location');
            if (parsed) {
              return res.json({
                resolved: {
                  ...parsed,
                  lat,
                  lng,
                  source: 'browser_gps',
                } satisfies ResolvedLocationResult,
              });
            }
          }
        }
      } catch {
        // Fall through to nearest India district centroid
      }
    }

    let nearest = INDIA_MANUAL_PRESETS[0];
    let bestDist = Number.POSITIVE_INFINITY;
    for (const p of INDIA_MANUAL_PRESETS) {
      const d = haversineDistanceKm(lat, lng, p.lat, p.lng);
      if (d < bestDist) {
        bestDist = d;
        nearest = p;
      }
    }
    return res.json({
      resolved: {
        locationName: bestDist <= 35 ? nearest.locationName : `GPS (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
        districtName: nearest.districtName,
        stateName: nearest.stateName,
        lat,
        lng,
        pincode: null,
        formattedAddress: `Near ${nearest.districtName}, ${nearest.stateName}`,
        source: 'browser_gps',
      } satisfies ResolvedLocationResult,
    });
  });

  // ---------- Incidents & Location Selection ----------

  app.get('/api/incidents', (req, res) => {
    const includeTraining = req.query.includeTraining === '1';
    res.json({ incidents: listIncidents(includeTraining) });
  });

  app.post('/api/incidents', (req, res) => {
    if (isDemoSessionActor(req)) {
      return res.status(403).json({ error: 'Exit Guided Demo before creating a live operational incident.' });
    }
    const input = req.body as CreateIncidentInput;
    if (!input || !input.locationName || typeof input.lat !== 'number' || typeof input.lng !== 'number') {
      return res.status(400).json({ error: 'Location name, latitude, and longitude are required.' });
    }
    const inc = createIncident(input, req.actor.name);
    logAuditEvent(req.actor.role, req.actor.name, 'incident', inc.id, `Created incident zone ${inc.locationName} (${inc.disasterType})`, {}, req.actor.user?.id ?? null);
    res.status(201).json({ incident: inc });
  });

  app.patch('/api/incidents/:id/radius', (req, res) => {
    if (isDemoSessionActor(req) && !req.params.id.startsWith('TRN-')) {
      return res.status(403).json({ error: 'Demo Coordinator session cannot alter live incidents.' });
    }
    const radius = Number(req.body?.radiusKm) as RadiusOptionKm;
    if (![5, 10, 25, 50].includes(radius)) {
      return res.status(400).json({ error: 'Radius must be 5, 10, 25, or 50 km.' });
    }
    const updated = updateIncidentRadius(req.params.id, radius);
    if (!updated) {
      return res.status(404).json({ error: 'Incident not found.' });
    }
    return res.json({ incident: updated });
  });

  // ---------- India Public Sources ----------

  app.get('/api/sources/india', async (req, res) => {
    const incidentId = typeof req.query.incidentId === 'string' ? req.query.incidentId : null;
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    if (forceRefresh) {
      const ip = req.ip || 'unknown';
      if (!checkRateLimit(`sources-refresh:${ip}`, 12, 5 * 60_000)) {
        return res.status(429).json({
          error: 'Source refresh rate limit reached. Automatic refresh runs every 5 minutes.',
        });
      }
    }
    const incident = incidentId ? getIncidentById(incidentId) : null;
    const facCount = listOperationalFacilities(incidentId).length;
    const payload = await fetchIndiaSourcesPayload(incident, facCount, forceRefresh);
    return res.json(payload);
  });

  // ---------- Supabase Read-Only Reference Datasets (Filtered / Paginated / Cached) ----------

  app.get('/api/reference/status', async (req, res) => {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const status = await getSupabaseReferenceStatusSummary(forceRefresh);
    res.json(status);
  });

  app.get('/api/reference/district-context', async (req, res) => {
    const stateName = typeof req.query.state === 'string' ? req.query.state : null;
    const districtName = typeof req.query.district === 'string' ? req.query.district : null;
    const includeBoundary = req.query.includeBoundary === '1' || req.query.includeBoundary === 'true';
    const ctx = await getDistrictReferenceContext({ stateName, districtName, includeBoundary });
    res.json(ctx);
  });

  app.get('/api/reference/cwc-telemetry', async (req, res) => {
    const state = typeof req.query.state === 'string' ? req.query.state : null;
    const district = typeof req.query.district === 'string' ? req.query.district : null;
    const station = typeof req.query.station === 'string' ? req.query.station : null;
    const recordType = typeof req.query.recordType === 'string' ? req.query.recordType : null;
    const from = typeof req.query.from === 'string' ? req.query.from : null;
    const to = typeof req.query.to === 'string' ? req.query.to : null;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 25;
    const offset = typeof req.query.offset === 'string' ? Number(req.query.offset) : 0;
    const result = await queryCwcTelemetry({
      state,
      district,
      station,
      recordType,
      from,
      to,
      limit,
      offset,
    });
    res.json(result);
  });

  app.get('/api/reference/floods', async (req, res) => {
    const state = typeof req.query.state === 'string' ? req.query.state : null;
    const district = typeof req.query.district === 'string' ? req.query.district : null;
    const severity = typeof req.query.severity === 'string' ? req.query.severity : null;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 20;
    const offset = typeof req.query.offset === 'string' ? Number(req.query.offset) : 0;
    const result = await queryHistoricalFloodEvents({ state, district, severity, limit, offset });
    res.json(result);
  });

  app.get('/api/reference/hospital-capacity', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : null;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 34;
    const offset = typeof req.query.offset === 'string' ? Number(req.query.offset) : 0;
    const result = await queryDailyHospitalCapacity({ q, limit, offset });
    res.json(result);
  });

  app.get('/api/reference/nhm-ambulances', async (req, res) => {
    const state = typeof req.query.state === 'string' ? req.query.state : null;
    const result = await listNhmAmbulances(state);
    res.json(result);
  });

  app.get('/api/env-audit', (_req, res) => {
    res.json({
      configured: {
        VITE_SUPABASE_URL: Boolean((process.env.VITE_SUPABASE_URL || '').trim()),
        VITE_SUPABASE_PUBLISHABLE_KEY: Boolean((process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim()),
        VITE_GOOGLE_MAPS_API_KEY: Boolean((process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim()),
        IMD_API_KEY: Boolean((process.env.IMD_API_KEY || '').trim()),
        IMD_WARNINGS_API_URL: Boolean((process.env.IMD_WARNINGS_API_URL || '').trim()),
        CWC_FLOOD_API_URL: Boolean((process.env.CWC_FLOOD_API_URL || '').trim()),
        ISRO_BHUVAN_API_URL: Boolean((process.env.ISRO_BHUVAN_API_URL || '').trim()),
        SDMA_ALERT_FEED_URL: Boolean((process.env.SDMA_ALERT_FEED_URL || '').trim()),
        SURAKSHA_ADMIN_PASSCODE: Boolean((process.env.SURAKSHA_ADMIN_PASSCODE || '').trim()),
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/weather/forecast', async (req, res) => {
    const rawLat = typeof req.query.lat === 'string' ? req.query.lat.trim() : '';
    const rawLng = typeof req.query.lng === 'string' ? req.query.lng.trim() : '';
    const lat = rawLat === '' ? 28.6139 : Number(rawLat);
    const lng = rawLng === '' ? 77.209 : Number(rawLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ error: 'Invalid lat/lng coordinates for weather lookup.' });
    }
    const label =
      typeof req.query.locationName === 'string' && req.query.locationName.trim()
        ? req.query.locationName.trim().slice(0, 120)
        : 'Selected India Location';
    const payload = await fetchOpenMeteoForecast(lat, lng, label);
    return res.json(payload);
  });

  app.get('/api/hazards/live', async (req, res) => {
    const incidentId = typeof req.query.incidentId === 'string' ? req.query.incidentId : null;
    const incident = incidentId ? getIncidentById(incidentId) : null;
    const bundle = await fetchLiveHazardsBundle(incident);
    res.json(bundle);
  });

  app.get('/api/reference/source-registry', async (_req, res) => {
    const result = await fetchDisasterSourceRegistry();
    res.json(result);
  });

  app.get('/api/reference/external-facilities', async (req, res) => {
    const state = typeof req.query.state === 'string' ? req.query.state : null;
    const district = typeof req.query.district === 'string' ? req.query.district : null;
    const facilityType = typeof req.query.facilityType === 'string' ? req.query.facilityType : null;
    const q = typeof req.query.q === 'string' ? req.query.q : null;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 25;
    const offset = typeof req.query.offset === 'string' ? Number(req.query.offset) : 0;
    const result = await queryExternalHealthFacilities({
      state,
      district,
      facilityType,
      q,
      limit,
      offset,
    });
    res.json(result);
  });

  app.get('/api/reference/alerts-archive', async (req, res) => {
    const state = typeof req.query.state === 'string' ? req.query.state : null;
    const hazardType = typeof req.query.hazardType === 'string' ? req.query.hazardType : null;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 25;
    const offset = typeof req.query.offset === 'string' ? Number(req.query.offset) : 0;
    const result = await queryDisasterAlertArchive({ state, hazardType, limit, offset });
    res.json(result);
  });

  app.get('/api/reference/hazard-observations', async (req, res) => {
    const sourceCode = typeof req.query.sourceCode === 'string' ? req.query.sourceCode : null;
    const hazardType = typeof req.query.hazardType === 'string' ? req.query.hazardType : null;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 25;
    const offset = typeof req.query.offset === 'string' ? Number(req.query.offset) : 0;
    const result = await queryLiveHazardObservations({ sourceCode, hazardType, limit, offset });
    res.json(result);
  });

  app.get('/api/reference/facilities', async (req, res) => {
    const parseCoord = (v: unknown) => {
      if (typeof v !== 'string' || !v.trim()) return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const q = typeof req.query.q === 'string' ? req.query.q : null;
    const state = typeof req.query.state === 'string' ? req.query.state : null;
    const district = typeof req.query.district === 'string' ? req.query.district : null;
    const locality = typeof req.query.locality === 'string' ? req.query.locality : null;
    const lat = parseCoord(req.query.lat);
    const lng = parseCoord(req.query.lng);
    const radiusKm = parseCoord(req.query.radiusKm);
    const category = typeof req.query.category === 'string' ? req.query.category : null;
    const source = typeof req.query.source === 'string' ? req.query.source : null;
    const ownership = typeof req.query.ownership === 'string' ? req.query.ownership : null;
    const hasCoords = typeof req.query.hasCoords === 'string' ? req.query.hasCoords : null;
    const hasContact = typeof req.query.hasContact === 'string' ? req.query.hasContact : null;
    const hasBeds = typeof req.query.hasBeds === 'string' ? req.query.hasBeds : null;
    const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 25;
    const result = await queryPaginatedFacilityDirectory({
      q,
      state,
      district,
      locality,
      lat,
      lng,
      radiusKm,
      category,
      source,
      ownership,
      hasCoords,
      hasContact,
      hasBeds,
      page,
      limit,
    });
    res.json(result);
  });

  app.get('/api/reference/facilities/map-points', async (req, res) => {
    const parseCoord = (v: unknown) => {
      if (typeof v !== 'string' || !v.trim()) return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const south = parseCoord(req.query.south);
    const west = parseCoord(req.query.west);
    const north = parseCoord(req.query.north);
    const east = parseCoord(req.query.east);
    const centerLat = parseCoord(req.query.centerLat);
    const centerLng = parseCoord(req.query.centerLng);
    const radiusKm = parseCoord(req.query.radiusKm);
    const state = typeof req.query.state === 'string' ? req.query.state : null;
    const district = typeof req.query.district === 'string' ? req.query.district : null;
    const category = typeof req.query.category === 'string' ? req.query.category : null;
    const source = typeof req.query.source === 'string' ? req.query.source : null;
    const q = typeof req.query.q === 'string' ? req.query.q : null;
    const hasContact = typeof req.query.hasContact === 'string' ? req.query.hasContact : null;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 320;
    const result = await queryFacilityMapPoints({
      south,
      west,
      north,
      east,
      centerLat,
      centerLng,
      radiusKm,
      state,
      district,
      category,
      source,
      q,
      hasContact,
      limit,
    });
    res.json(result);
  });

  app.get('/api/reference/state-capacity-baseline', async (req, res) => {
    const state = typeof req.query.state === 'string' ? req.query.state : null;
    const result = await queryStateCapacityBaseline(state);
    res.json(result);
  });

  app.get('/api/reference/hospital-detail', async (req, res) => {
    const id = typeof req.query.id === 'string' ? req.query.id : null;
    const name = typeof req.query.name === 'string' ? req.query.name : null;
    const result = await queryHospitalDetailByIdOrName({ id, name });
    res.json(result);
  });

  // ---------- Operational Facilities & Bulk CSV/Excel Import ----------

  app.get('/api/facilities', (req, res) => {
    const incidentId = typeof req.query.incidentId === 'string' ? req.query.incidentId : null;
    const facilities = listOperationalFacilities(incidentId);
    res.json({ facilities });
  });

  app.post('/api/facilities', requireRoles(['hospital_staff', 'hospital_incharge', 'coordinator', 'admin']), (req, res) => {
    const body = req.body || {};
    if (rejectDemoWriteOutsideTraining(req, res, body.incidentId)) return;
    const isDemo = isDemoSessionActor(req);
    const resolvedIncidentId = isDemo
      ? resolveDemoTrainingIncidentId(req, body.incidentId)
      : typeof body.incidentId === 'string' && !body.incidentId.startsWith('TRN-')
        ? body.incidentId
        : null;

    if (req.actor.role === 'hospital_staff' && req.actor.user) {
      const targetName = String(body.name || req.actor.user.organization || '').trim();
      const targetState = String(body.stateName || req.actor.user.stateName || '').trim();
      const targetDistrict = String(body.districtName || req.actor.user.districtName || '').trim();
      const allowed = isHospitalRecordForUser(
        {
          facilityId: typeof body.id === 'string' ? body.id : null,
          facilityName: targetName,
          stateName: targetState,
          district: targetDistrict,
        },
        req.actor.user
      );
      if (!allowed) {
        return res.status(403).json({
          error: 'Access denied: Hospital Staff can only update capacity for their own assigned hospital.',
        });
      }
    }

    const existingFacs = listOperationalFacilities(resolvedIncidentId, isDemo);
    const existingFac = typeof body.id === 'string' ? existingFacs.find((f) => f.id === body.id) : undefined;
    const lat = typeof body.lat === 'number' && Number.isFinite(body.lat) ? body.lat : (existingFac?.lat ?? 0);
    const lng = typeof body.lng === 'number' && Number.isFinite(body.lng) ? body.lng : (existingFac?.lng ?? 0);
    const name = String(body.name || existingFac?.name || (req.actor.role === 'hospital_staff' ? req.actor.user?.organization : '') || '').trim();
    const isStaffSelfUpdate = req.actor.role === 'hospital_staff' && Boolean(req.actor.user);

    if (!name || (!isStaffSelfUpdate && (typeof body.lat !== 'number' || typeof body.lng !== 'number'))) {
      return res.status(400).json({ error: 'Facility name and valid coordinates are required.' });
    }

    const isVerifier = ['hospital_incharge', 'coordinator', 'admin'].includes(req.actor.role);
    const created = upsertOperationalFacility({
      id: typeof body.id === 'string' ? body.id : undefined,
      incidentId: resolvedIncidentId,
      name,
      facilityType: String(body.facilityType || existingFac?.facilityType || 'Hospital'),
      stateName: String(body.stateName || existingFac?.stateName || req.actor.user?.stateName || 'India'),
      districtName: String(body.districtName || existingFac?.districtName || req.actor.user?.districtName || 'District'),
      address: String(body.address || existingFac?.address || ''),
      phone: String(body.phone || existingFac?.phone || ''),
      lat,
      lng,
      emergencyCapable:
        typeof body.emergencyCapable === 'boolean' || body.emergencyCapable === null
          ? body.emergencyCapable
          : (existingFac?.emergencyCapable ?? null),
      icuBedsTotal:
        typeof body.icuBedsTotal === 'number' || body.icuBedsTotal === null
          ? body.icuBedsTotal
          : (existingFac?.icuBedsTotal ?? null),
      icuBedsAvailable:
        typeof body.icuBedsAvailable === 'number' || body.icuBedsAvailable === null
          ? body.icuBedsAvailable
          : (existingFac?.icuBedsAvailable ?? null),
      ventilatorsAvailable:
        typeof body.ventilatorsAvailable === 'number' || body.ventilatorsAvailable === null
          ? body.ventilatorsAvailable
          : (existingFac?.ventilatorsAvailable ?? null),
      dialysisStations:
        typeof body.dialysisStations === 'number' || body.dialysisStations === null
          ? body.dialysisStations
          : (existingFac?.dialysisStations ?? null),
      dialysisStatus: body.dialysisStatus ?? existingFac?.dialysisStatus,
      oxygenAvailableHours:
        typeof body.oxygenAvailableHours === 'number' || body.oxygenAvailableHours === null
          ? body.oxygenAvailableHours
          : (existingFac?.oxygenAvailableHours ?? null),
      oxygenStatus: body.oxygenStatus ?? existingFac?.oxygenStatus,
      backupPowerHours:
        typeof body.backupPowerHours === 'number' || body.backupPowerHours === null
          ? body.backupPowerHours
          : (existingFac?.backupPowerHours ?? null),
      operationalStatus: body.operationalStatus || existingFac?.operationalStatus || 'operational',
      verificationStatus: isVerifier ? body.verificationStatus || 'Verified' : 'Reported',
      verifiedByName: isVerifier ? req.actor.name : null,
      sourceNote: body.sourceNote || `Updated by ${req.actor.name} (${req.actor.role})`,
    });
    logAuditEvent(req.actor.role, req.actor.name, 'facility', created.id, `Upserted facility ${created.name}`, {}, req.actor.user?.id ?? null);
    res.status(201).json({ facility: created });
  });

  app.post('/api/facilities/:id/verify', requireRoles(['hospital_incharge', 'coordinator', 'admin']), (req, res) => {
    if (rejectDemoEntityWriteOutsideTraining(req, res, 'operational_facilities', req.params.id)) return;
    const verified = verifyOperationalFacility(req.params.id, req.actor.name);
    if (!verified) return res.status(404).json({ error: 'Facility not found.' });
    logAuditEvent(req.actor.role, req.actor.name, 'facility', verified.id, `Verified operational capacity for ${verified.name}`, {}, req.actor.user?.id ?? null);
    res.json({ facility: verified });
  });

  app.post('/api/facilities/:id/request-update', requireRoles(['rescue_admin', 'coordinator', 'admin']), (req, res) => {
    if (rejectDemoEntityWriteOutsideTraining(req, res, 'operational_facilities', req.params.id)) return;
    const isDemo = isDemoSessionActor(req);
    const allFacs = listOperationalFacilities(null, isDemo);
    const fac = allFacs.find((f) => f.id === req.params.id);
    if (!fac) {
      return res.status(404).json({ error: 'Facility not found in active operational scope.' });
    }
    const requestedAt = new Date().toISOString();
    const maskedRecipient = fac.phone ? fac.phone.replace(/\d(?=\d{4})/g, '*') : fac.name;
    insertNotificationLog({
      channel: 'sms',
      recipientMasked: maskedRecipient,
      templateType: 'capacity_update_request',
      status: fac.phone ? 'not_connected' : 'failed',
      messagePreview: `SURAKSHA Command (${req.actor.name}) requested fresh bed, oxygen, and ventilator capacity update for ${fac.name} (${fac.districtName}).`,
    });
    logAuditEvent(
      req.actor.role,
      req.actor.name,
      'facility_update_request',
      fac.id,
      `Requested fresh capacity update from ${fac.name}`,
      { facilityName: fac.name, districtName: fac.districtName, requestedAt },
      req.actor.user?.id ?? null
    );
    res.status(201).json({
      ok: true,
      facilityId: fac.id,
      facilityName: fac.name,
      requestedAt,
      requestedBy: req.actor.name,
      message: `Capacity update alert logged for ${fac.name}.`,
    });
  });

  app.post('/api/facilities/import-preview', requireRoles(['hospital_incharge', 'coordinator', 'admin']), (req, res) => {
    try {
      const { fileName, fileBase64 } = req.body || {};
      if (!fileBase64 || typeof fileBase64 !== 'string') {
        return res.status(400).json({ error: 'Spreadsheet file payload is required.' });
      }
      const buf = Buffer.from(fileBase64, 'base64');
      const wb = XLSX.read(buf, { type: 'buffer' });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) {
        return res.status(400).json({ error: 'Spreadsheet has no readable sheet.' });
      }
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheet], { defval: '' });
      const existing = listOperationalFacilities(null, false);
      const preview = validateAndPreviewFacilityRows(rawRows, String(fileName || 'facilities.csv'), existing);
      return res.json(preview);
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to parse spreadsheet.' });
    }
  });

  app.post('/api/facilities/import', requireRoles(['hospital_incharge', 'coordinator', 'admin']), (req, res) => {
    const { incidentId, rows, markOperational } = req.body as {
      incidentId?: string | null;
      rows: FacilityImportRowPreview[];
      markOperational?: boolean;
    };
    if (rejectDemoWriteOutsideTraining(req, res, incidentId)) return;
    if (!Array.isArray(rows)) {
      return res.status(400).json({ error: 'Rows array required.' });
    }
    const imported = [];
    for (const r of rows) {
      if (r.validationStatus !== 'ready' || r.lat === null || r.lng === null) continue;
      const fac = upsertOperationalFacility({
        incidentId: incidentId ?? null,
        name: r.name,
        facilityType: r.facilityType || 'Hospital',
        stateName: r.stateName,
        districtName: r.districtName,
        address: r.address,
        phone: r.phone,
        lat: r.lat,
        lng: r.lng,
        emergencyCapable: r.emergencyCapable,
        icuBedsAvailable: r.icuBedsAvailable,
        dialysisStations: r.dialysisStations,
        oxygenAvailableHours: r.oxygenAvailableHours,
        backupPowerHours: r.backupPowerHours,
        operationalStatus: markOperational ? 'operational' : 'unknown',
        // Imported rows stay awaiting staff capacity confirmation until hospital staff verify operational readiness
        verificationStatus: 'Unverified',
        sourceNote: `Bulk spreadsheet import by ${req.actor.name} — live capacity not reported (awaiting staff check)`,
      });
      imported.push(fac);
    }
    logAuditEvent(req.actor.role, req.actor.name, 'facility_import', incidentId || 'national', `Imported ${imported.length} facility rows awaiting staff capacity check`, {}, req.actor.user?.id ?? null);
    return res.status(201).json({ importedCount: imported.length, facilities: imported });
  });

  // ---------- CareGraph Dependencies ----------

  app.get('/api/caregraph/dependencies', (req, res) => {
    const incidentId = typeof req.query.incidentId === 'string' ? req.query.incidentId : null;
    res.json({ dependencies: listFacilityDependencies(incidentId) });
  });

  app.post('/api/caregraph/dependencies', requireRoles(['hospital_staff', 'hospital_incharge', 'coordinator', 'admin']), (req, res) => {
    const input = req.body as CreateFacilityDependencyInput;
    if (rejectDemoWriteOutsideTraining(req, res, input?.incidentId)) return;
    if (!input || !input.facilityName || !input.dependencyType) {
      return res.status(400).json({ error: 'Facility name and dependency type are required.' });
    }
    const dep = createFacilityDependency(input, req.actor.role, req.actor.name);
    logAuditEvent(req.actor.role, req.actor.name, 'dependency', dep.id, `Recorded ${dep.dependencyType} (${dep.status})`, {}, req.actor.user?.id ?? null);
    res.status(201).json({ dependency: dep });
  });

  app.post('/api/caregraph/dependencies/:id/verify', requireRoles(['hospital_incharge', 'coordinator', 'admin']), (req, res) => {
    if (rejectDemoEntityWriteOutsideTraining(req, res, 'facility_dependencies', req.params.id)) return;
    const dep = verifyFacilityDependency(req.params.id, req.actor.name);
    if (!dep) return res.status(404).json({ error: 'Dependency record not found.' });
    logAuditEvent(req.actor.role, req.actor.name, 'dependency', dep.id, 'Verified facility dependency record', {}, req.actor.user?.id ?? null);
    res.json({ dependency: dep });
  });

  // ---------- Hospital Staff Scoped Real Profile & CareClock ----------

  app.get(
    '/api/hospital/overview',
    requireRoles(['hospital_staff', 'hospital_incharge', 'coordinator', 'admin']),
    async (req, res) => {
      if (!req.actor.user) {
        return res.status(403).json({ error: 'Authorised staff sign-in required.' });
      }
      const user = req.actor.user;
      const isDemo = isDemoSessionActor(req);
      const requestedIncidentId = typeof req.query.incidentId === 'string' ? req.query.incidentId : null;
      const demoTrnId = isDemo ? resolveDemoTrainingIncidentId(req, requestedIncidentId) : null;

      const requestedId = typeof req.query.facilityId === 'string' && req.actor.role !== 'hospital_staff'
        ? req.query.facilityId
        : user.hospitalFacilityId || null;
      const requestedName = typeof req.query.facilityName === 'string' && req.actor.role !== 'hospital_staff'
        ? req.query.facilityName
        : user.organization;

      const [dirRes, distRes, regionDirRes] = await Promise.all([
        isDemo
          ? Promise.resolve(null)
          : queryHospitalDetailByIdOrName({ id: requestedId, name: requestedName }).catch(() => null),
        getDistrictReferenceContext({
          stateName: user.stateName,
          districtName: user.districtName,
          includeBoundary: false,
        }).catch(() => null),
        queryPaginatedFacilityDirectory({
          state: user.stateName,
          district: user.districtName,
          limit: 24,
        }).catch(() => null),
      ]);

      const localFacs = isDemo
        ? demoTrnId
          ? listOperationalFacilities(demoTrnId, true)
          : []
        : listOperationalFacilities(null, false).filter(
            (f) => !(f.incidentId && f.incidentId.startsWith('TRN-'))
          );
      const matchedLocalFac =
        localFacs.find((f) =>
          isHospitalRecordForUser(
            {
              facilityId: f.id,
              facilityName: f.name,
              stateName: f.stateName,
              district: f.districtName,
            },
            {
              role: 'hospital_staff',
              organization: requestedName,
              hospitalFacilityId: requestedId,
              stateName: user.stateName,
              districtName: user.districtName,
            }
          )
        ) ||
        (isDemo ? localFacs[0] || null : null);

      const scopedDependencies = (isDemo
        ? demoTrnId
          ? listFacilityDependencies(demoTrnId)
          : []
        : listFacilityDependencies(null).filter(
            (dep) => !(dep.incidentId && dep.incidentId.startsWith('TRN-'))
          )
      ).filter((dep) =>
        isHospitalRecordForUser(
          {
            facilityId: dep.facilityId,
            facilityName: dep.facilityName,
            stateName: dep.stateName,
            district: dep.district,
          },
          {
            role: 'hospital_staff',
            organization: requestedName,
            hospitalFacilityId: requestedId,
            stateName: user.stateName,
            districtName: user.districtName,
          }
        )
      );

      const dirFac = dirRes?.facility ?? null;
      const capSum = dirFac?.capacitySummary ?? null;
      const totalBeds =
        matchedLocalFac?.icuBedsTotal ??
        capSum?.totalBeds ??
        dirFac?.directoryTotalBeds ??
        null;

      const timestamps = [
        matchedLocalFac?.updatedAt,
        scopedDependencies[0]?.updatedAt,
        capSum?.reportDate,
        dirFac?.importedAt,
      ].filter((v): v is string => Boolean(v));
      const lastUpdatedAt =
        timestamps.sort((a, b) => Date.parse(b) - Date.parse(a))[0] || null;

      const hi = distRes?.healthInfrastructure ?? null;
      const sumNullable = (a: number | null | undefined, b: number | null | undefined): number | null => {
        if (a === null || a === undefined) return b ?? null;
        if (b === null || b === undefined) return a;
        return a + b;
      };

      const incomingReferrals = listHospitalIncomingReferrals({
        incidentId: isDemo ? demoTrnId : null,
        isDemo,
        facilityId: matchedLocalFac?.id || dirFac?.id || user.hospitalFacilityId || null,
        facilityName: dirFac?.name || matchedLocalFac?.name || user.organization,
        user,
      });

      const assignedLat = matchedLocalFac?.lat ?? dirFac?.lat ?? null;
      const assignedLng = matchedLocalFac?.lng ?? dirFac?.lng ?? null;
      const assignedName = dirFac?.name || matchedLocalFac?.name || user.organization;
      const assignedFacId = matchedLocalFac?.id || dirFac?.id || user.hospitalFacilityId || null;
      const calcDistanceKm = (latVal?: number | null, lngVal?: number | null): number | null => {
        if (!isValidIndiaCoordinate(assignedLat, assignedLng) || !isValidIndiaCoordinate(latVal, lngVal)) {
          return null;
        }
        return Math.round(haversineDistanceKm(assignedLat!, assignedLng!, latVal!, lngVal!) * 10) / 10;
      };

      const regionalMap = new Map<string, HospitalDirectoryCardItem>();
      const pushRegionalCard = (item: HospitalDirectoryCardItem) => {
        const normKey = `${item.name.trim().toLowerCase()}|${item.districtName.trim().toLowerCase()}`;
        if (!item.name.trim() || regionalMap.has(normKey)) return;
        regionalMap.set(normKey, item);
      };

      for (const f of localFacs) {
        if (
          !isDemo &&
          user.districtName &&
          !user.districtName.toLowerCase().includes('all') &&
          f.districtName.trim().toLowerCase() !== user.districtName.trim().toLowerCase()
        ) {
          continue;
        }
        const isAssigned = Boolean(
          (assignedFacId && f.id === assignedFacId) ||
            f.name.trim().toLowerCase() === assignedName.trim().toLowerCase()
        );
        const capParts: string[] = [];
        if (f.icuBedsAvailable !== null && f.icuBedsAvailable !== undefined) {
          capParts.push(`ICU beds: ${f.icuBedsAvailable}`);
        }
        if (f.oxygenStatus && f.oxygenStatus !== 'unknown') {
          capParts.push(`Oxygen: ${f.oxygenStatus}`);
        }
        if (f.dialysisStatus && f.dialysisStatus !== 'unknown') {
          capParts.push(`Dialysis: ${f.dialysisStatus}`);
        }
        if (f.emergencyCapable) {
          capParts.push('Emergency Care');
        }
        pushRegionalCard({
          id: f.id,
          name: f.name,
          hospitalType: f.facilityType || null,
          districtName: f.districtName,
          stateName: f.stateName,
          address: f.address || null,
          phone: f.phone?.trim() || null,
          distanceKm: isAssigned ? 0 : calcDistanceKm(f.lat, f.lng),
          facilities: capParts.length > 0 ? capParts.join(' · ') : f.sourceNote || null,
          specialties: null,
          verificationStatus: f.verificationStatus || null,
          sourceLabel: isDemo ? 'SURAKSHA Chamoli Training Log' : 'SURAKSHA Operational Log',
          isAssignedHospital: isAssigned,
        });
      }

      for (const df of regionDirRes?.items || []) {
        const isAssigned = Boolean(
          (assignedFacId && df.id === assignedFacId) ||
            df.name.trim().toLowerCase() === assignedName.trim().toLowerCase()
        );
        pushRegionalCard({
          id: df.id,
          name: df.name,
          hospitalType: df.facilityType || null,
          districtName: df.districtName || user.districtName,
          stateName: df.stateName || user.stateName,
          address: df.address || null,
          phone: df.phone?.trim() || df.emergencyNumber?.trim() || df.helpline?.trim() || df.telephone?.trim() || null,
          distanceKm: isAssigned ? 0 : calcDistanceKm(df.lat, df.lng),
          facilities: df.facilities || null,
          specialties: df.specialties || null,
          verificationStatus: df.verificationStatus || null,
          sourceLabel:
            df.sourceKey === 'esri_external'
              ? 'ESRI India Health Facility Reference'
              : 'National Hospital Directory',
          isAssignedHospital: isAssigned,
        });
      }

      const regionalHospitals = Array.from(regionalMap.values())
        .sort((a, b) => {
          if (a.isAssignedHospital !== b.isAssignedHospital) return a.isAssignedHospital ? -1 : 1;
          if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
          if (a.distanceKm !== null) return -1;
          if (b.distanceKm !== null) return 1;
          return a.name.localeCompare(b.name);
        })
        .slice(0, 24);
      const regionalHospitalsTotal = Math.max(
        regionalHospitals.length,
        regionDirRes?.totalCount ?? regionalHospitals.length
      );

      const payload: HospitalOverviewPayload = {
        generatedAt: new Date().toISOString(),
        hospital: {
          facilityId: matchedLocalFac?.id || dirFac?.id || user.hospitalFacilityId || null,
          name: dirFac?.name || matchedLocalFac?.name || user.organization,
          stateName: dirFac?.stateName || matchedLocalFac?.stateName || user.stateName,
          districtName: dirFac?.districtName || matchedLocalFac?.districtName || user.districtName,
          hospitalType: dirFac?.facilityType || matchedLocalFac?.facilityType || null,
          ownership: dirFac?.ownership || null,
          address: dirFac?.address || matchedLocalFac?.address || null,
          pincode: dirFac?.pincode || null,
          phone:
            matchedLocalFac?.phone ||
            dirFac?.emergencyNumber ||
            dirFac?.helpline ||
            dirFac?.phone ||
            dirFac?.telephone ||
            null,
          totalBeds,
          occupiedBeds: capSum?.occupiedBeds ?? null,
          vacantBeds: capSum?.vacantBeds ?? null,
          icuBedsTotal: matchedLocalFac?.icuBedsTotal ?? capSum?.icuBedsTotal ?? null,
          icuBedsAvailable: matchedLocalFac?.icuBedsAvailable ?? capSum?.icuBedsVacant ?? null,
          ventilatorsAvailable: matchedLocalFac?.ventilatorsAvailable ?? null,
          oxygenStatus: matchedLocalFac ? matchedLocalFac.oxygenStatus : null,
          oxygenAvailableHours: matchedLocalFac?.oxygenAvailableHours ?? null,
          dialysisStatus: matchedLocalFac ? matchedLocalFac.dialysisStatus : null,
          dialysisStations: matchedLocalFac?.dialysisStations ?? null,
          backupPowerHours: matchedLocalFac?.backupPowerHours ?? null,
          operationalStatus: matchedLocalFac?.operationalStatus ?? 'not_recorded',
          emergencyCapable:
            matchedLocalFac?.emergencyCapable ??
            (dirFac?.emergencyServices
              ? dirFac.emergencyServices.toLowerCase().includes('yes')
              : null),
          specialties: dirFac?.specialties || null,
          facilities: dirFac?.facilities || null,
          verificationStatus:
            matchedLocalFac?.verificationStatus || dirFac?.verificationStatus || null,
          sourceLabel: matchedLocalFac
            ? isDemo
              ? 'SURAKSHA Training Hospital Log'
              : 'SURAKSHA Operational Hospital Log'
            : dirFac
              ? dirFac.sourceKey === 'esri_external'
                ? 'ESRI India Health Facilities'
                : 'National Hospital Directory'
              : null,
          sourceFile: dirFac?.sourceFile || null,
          capacityReportDate: capSum?.reportDate || null,
          isCapacityHistoricalSnapshot: Boolean(capSum && !matchedLocalFac),
          lastUpdatedAt,
          lat: matchedLocalFac?.lat ?? dirFac?.lat ?? null,
          lng: matchedLocalFac?.lng ?? dirFac?.lng ?? null,
        },
        dependencies: scopedDependencies,
        incomingReferrals,
        regionalHospitalsTotal,
        regionalHospitals,
        districtContext: distRes
          ? {
              connected: distRes.connected,
              districtName: distRes.districtName || user.districtName,
              stateName: distRes.stateName || user.stateName,
              subCentresTotal: sumNullable(hi?.subCentresRural, hi?.subCentresUrban),
              phcsTotal: sumNullable(hi?.phcsRural, hi?.phcsUrban),
              chcsTotal: sumNullable(hi?.chcsRural, hi?.chcsUrban),
              subDivisionalHospitals: hi?.subDivisionalHospitals ?? null,
              districtHospitals: hi?.standaloneDistrictHospitals ?? null,
              medicalCollegesTotal: hi?.medicalCollegesTotal ?? null,
              nhmStateAmbulancesTotal: distRes.nhmAmbulanceState?.totalNhmAmbulanceUnits ?? null,
              climateRiskLabel: distRes.climateRisk?.riskLabel ?? null,
              asOfDate: hi?.asOfDate ?? null,
            }
          : null,
      };

      return res.json(payload);
    }
  );

  app.post(
    '/api/hospital/referrals/:requestId/acknowledge',
    requireRoles(['hospital_staff', 'hospital_incharge', 'coordinator', 'admin']),
    async (req, res) => {
      if (!req.actor.user) {
        return res.status(403).json({ error: 'Authorised hospital sign-in required.' });
      }
      const user = req.actor.user;
      const isDemo = isDemoSessionActor(req);
      const requestedIncidentId =
        typeof req.body?.incidentId === 'string'
          ? req.body.incidentId
          : typeof req.query.incidentId === 'string'
            ? req.query.incidentId
            : null;
      const demoTrnId = isDemo ? resolveDemoTrainingIncidentId(req, requestedIncidentId) : null;

      const requestedId = user.hospitalFacilityId || null;
      const requestedName = user.organization;
      const localFacs = isDemo
        ? demoTrnId
          ? listOperationalFacilities(demoTrnId, true)
          : []
        : listOperationalFacilities(null, false).filter(
            (f) => !(f.incidentId && f.incidentId.startsWith('TRN-'))
          );
      const matchedLocalFac =
        localFacs.find((f) =>
          isHospitalRecordForUser(
            {
              facilityId: f.id,
              facilityName: f.name,
              stateName: f.stateName,
              district: f.districtName,
            },
            {
              role: 'hospital_staff',
              organization: requestedName,
              hospitalFacilityId: requestedId,
              stateName: user.stateName,
              districtName: user.districtName,
            }
          )
        ) ||
        (isDemo ? localFacs[0] || null : null);

      const dirRes =
        !isDemo && !matchedLocalFac
          ? await queryHospitalDetailByIdOrName({ id: requestedId, name: requestedName }).catch(() => null)
          : null;
      const resolvedFacilityId = matchedLocalFac?.id || dirRes?.facility?.id || user.hospitalFacilityId || null;
      const resolvedFacilityName = dirRes?.facility?.name || matchedLocalFac?.name || user.organization;

      try {
        const result = acknowledgeHospitalReferral({
          requestId: req.params.requestId,
          isDemo,
          user,
          facilityId: resolvedFacilityId,
          facilityName: resolvedFacilityName,
        });
        logAuditEvent(
          req.actor.role,
          req.actor.name,
          'hospital_referral_ack',
          result.referral.requestId,
          `Acknowledged RescueTrack referral ${result.referral.referenceCode} -> CareClock ${result.careClockRecord.id}`,
          { careClockId: result.careClockRecord.id, alreadyAcknowledged: result.alreadyAcknowledged },
          user.id
        );
        return res.status(result.alreadyAcknowledged ? 200 : 201).json(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to acknowledge referral request.';
        const status = message.toLowerCase().includes('access denied') || message.toLowerCase().includes('cannot')
          ? 403
          : message.toLowerCase().includes('not found')
            ? 404
            : 400;
        return res.status(status).json({ error: message });
      }
    }
  );

  // ---------- CareClock & Explainable Alerts ----------

  app.get('/api/careclock/records', requireRoles(['hospital_staff', 'hospital_incharge', 'coordinator', 'admin']), (req, res) => {
    const isDemo = isDemoSessionActor(req);
    const requestedIncidentId = typeof req.query.incidentId === 'string' ? req.query.incidentId : null;
    if (!isDemo && requestedIncidentId?.startsWith('TRN-') && req.actor.role === 'hospital_staff') {
      return res.status(403).json({ error: 'Real Hospital Staff accounts cannot access training simulation records.' });
    }
    const incidentId = isDemo ? resolveDemoTrainingIncidentId(req, requestedIncidentId) : requestedIncidentId;
    if (isDemo && !incidentId) {
      return res.json({ records: [], alerts: [] });
    }
    const incident = incidentId ? getIncidentById(incidentId) : null;
    let records = listCareClockRecords(incidentId);
    if (req.actor.role === 'hospital_staff' && req.actor.user) {
      if (isDemo) {
        records = records.filter(
          (r) => r.incidentId === incidentId && isCareClockRecordForUser(r, req.actor.user!)
        );
      } else {
        records = records.filter(
          (r) =>
            !(r.incidentId && r.incidentId.startsWith('TRN-')) &&
            isCareClockRecordForUser(r, req.actor.user!)
        );
      }
    } else if (!isDemo) {
      records = records.filter((r) => !(r.incidentId && r.incidentId.startsWith('TRN-')) || r.incidentId === incidentId);
    }
    const deps = listFacilityDependencies(incidentId);
    const facs = listOperationalFacilities(incidentId);
    const roads = listRoadDisruptions(incidentId);
    const alerts = computeCareClockAlerts(records, deps, facs, roads, incident?.severity);
    res.json({ records, alerts });
  });

  app.post('/api/careclock/records', requireRoles(['hospital_staff', 'hospital_incharge', 'coordinator', 'admin']), (req, res) => {
    const input = req.body as CreateCareClockRecordInput;
    if (rejectDemoWriteOutsideTraining(req, res, input?.incidentId)) return;
    if (!input || !input.maskedPatientRef || !input.dueAt) {
      return res.status(400).json({ error: 'Masked patient ref and due window are required.' });
    }
    const isDemo = isDemoSessionActor(req);
    let normalizedInput: CreateCareClockRecordInput = { ...input };
    if (req.actor.role === 'hospital_staff' && req.actor.user) {
      const user = req.actor.user;
      normalizedInput = {
        ...input,
        incidentId: isDemo ? input.incidentId : null,
        facilityId: input.facilityId || user.hospitalFacilityId || 'CUSTOM',
        facilityName: input.facilityName || user.organization,
        stateName: input.stateName || user.stateName,
        district: input.district || user.districtName,
      };
      if (!isCareClockRecordForUser(normalizedInput, user)) {
        return res.status(403).json({
          error: 'Hospital Staff can only add CareClock entries for their authorised hospital.',
        });
      }
    } else if (!normalizedInput.facilityName) {
      return res.status(400).json({ error: 'Masked patient ref, facility, and due window are required.' });
    }
    const rec = createCareClockRecord(normalizedInput, req.actor.role, req.actor.name);
    logAuditEvent(req.actor.role, req.actor.name, 'careclock', rec.id, `Added CareClock deadline (${rec.careCategory})`, {}, req.actor.user?.id ?? null);
    res.status(201).json({ record: rec });
  });

  app.patch('/api/careclock/records/:id/status', requireRoles(['hospital_staff', 'hospital_incharge', 'coordinator', 'admin']), (req, res) => {
    if (rejectDemoEntityWriteOutsideTraining(req, res, 'careclock_records', req.params.id)) return;
    const existing = getCareClockRecordById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'CareClock record not found.' });
    if (
      req.actor.role === 'hospital_staff' &&
      req.actor.user &&
      !isCareClockRecordForUser(existing, req.actor.user)
    ) {
      return res.status(403).json({
        error: 'Access denied: this CareClock record belongs to another hospital.',
      });
    }
    const { status, note } = req.body || {};
    const rec = updateCareClockStatus(req.params.id, status, req.actor.role, req.actor.name, note);
    if (!rec) return res.status(404).json({ error: 'CareClock record not found.' });
    logAuditEvent(req.actor.role, req.actor.name, 'careclock', rec.id, `Updated CareClock status to ${status}`, {}, req.actor.user?.id ?? null);
    res.json({ record: rec });
  });

  // ---------- Road Disruptions ----------

  app.get('/api/roads/disruptions', (req, res) => {
    const isDemo = isDemoSessionActor(req);
    const requestedIncidentId = typeof req.query.incidentId === 'string' ? req.query.incidentId : null;
    const incidentId = isDemo ? resolveDemoTrainingIncidentId(req, requestedIncidentId) : requestedIncidentId;
    if (isDemo && !incidentId) {
      return res.json({ disruptions: [] });
    }
    const stateName = typeof req.query.state === 'string' ? req.query.state : null;
    const districtName = typeof req.query.district === 'string' ? req.query.district : null;
    let disruptions = listRoadDisruptions(incidentId, { stateName, districtName });
    if (!isDemo && !(incidentId && incidentId.startsWith('TRN-'))) {
      disruptions = disruptions.filter((rd) => !(rd.incidentId && rd.incidentId.startsWith('TRN-')));
    }
    if (req.actor.role === 'rescue_admin' && req.actor.user) {
      disruptions = disruptions.filter((rd) =>
        isLocationInRescueAdminRegion(rd.stateName, rd.districtName, req.actor.user!)
      );
    }
    res.json({ disruptions });
  });

  app.post('/api/roads/disruptions', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`roads:${ip}`, 15, 5 * 60_000)) {
      return res.status(429).json({ error: 'Too many road disruption submissions. Please wait a few minutes.' });
    }
    const input = req.body as CreateRoadDisruptionInput;
    if (rejectDemoWriteOutsideTraining(req, res, input?.incidentId)) return;
    if (!input || !input.roadName?.trim() || !input.districtName?.trim() || !Array.isArray(input.pathCoords) || input.pathCoords.length < 2) {
      return res.status(400).json({ error: 'Road name, district, and at least 2 path coordinates are required.' });
    }
    if (
      req.actor.role === 'rescue_admin' &&
      req.actor.user &&
      !isLocationInRescueAdminRegion(input.stateName, input.districtName, req.actor.user)
    ) {
      return res.status(403).json({
        error: 'Access denied: cannot log road disruptions outside your assigned region.',
      });
    }
    const isVerifier = ['coordinator', 'admin', 'rescue_admin'].includes(req.actor.role);
    const created = createRoadDisruption(
      {
        ...input,
        severity: isVerifier ? input.severity || 'caution' : 'caution',
        segmentLabel: input.segmentLabel?.trim() || (input.fromLocation && input.toLocation ? `${input.fromLocation} – ${input.toLocation}` : input.roadName.trim()),
        obstructionType: input.obstructionType || 'Flooding / waterlogging',
        verificationStatus: isVerifier && input.verificationStatus ? input.verificationStatus : 'Reported — awaiting verification',
        sourceName: input.sourceName?.trim() || (req.actor.role === 'citizen' ? 'Citizen field submission' : `${req.actor.name} (${req.actor.role})`),
      },
      req.actor.role,
      req.actor.name
    );
    logAuditEvent(req.actor.role, req.actor.name, 'road_disruption', created.id, `Logged road disruption: ${created.roadName} (${created.obstructionType})`, {}, req.actor.user?.id ?? null);
    res.status(201).json({ disruption: created });
  });

  app.patch('/api/roads/disruptions/:id', requireRoles(['rescue_admin', 'coordinator', 'hospital_incharge', 'admin']), (req, res) => {
    if (rejectDemoEntityWriteOutsideTraining(req, res, 'road_disruptions', req.params.id)) return;
    const existing = getRoadDisruptionById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Road disruption record not found.' });
    if (
      req.actor.role === 'rescue_admin' &&
      req.actor.user &&
      !isLocationInRescueAdminRegion(existing.stateName, existing.districtName, req.actor.user)
    ) {
      return res.status(403).json({
        error: 'Access denied: road disruption is outside your assigned region.',
      });
    }
    const { verificationStatus, notes, severity, alternateRouteLabel, alternatePathCoords } = req.body as {
      verificationStatus: RoadDisruptionVerificationStatus;
      notes?: string;
      severity?: RoadDisruptionSeverity;
      alternateRouteLabel?: string | null;
      alternatePathCoords?: Array<{ lat: number; lng: number }>;
    };
    if (!verificationStatus) {
      return res.status(400).json({ error: 'verificationStatus is required.' });
    }
    const updated = updateRoadDisruptionStatus(req.params.id, verificationStatus, req.actor.name, notes, {
      severity,
      alternateRouteLabel,
      alternatePathCoords,
    });
    if (!updated) return res.status(404).json({ error: 'Road disruption record not found.' });
    logAuditEvent(req.actor.role, req.actor.name, 'road_disruption', updated.id, `Updated road ${updated.roadName} -> ${verificationStatus}`, {}, req.actor.user?.id ?? null);
    res.json({ disruption: updated });
  });

  // ---------- Integrated CareClock -> CareGraph -> RescueTrack Workflow ----------

  app.post('/api/workflows/careclock-recommend', requireRoles(['hospital_staff', 'hospital_incharge', 'coordinator', 'admin']), (req, res) => {
    const { careClockId, incidentId } = req.body as { careClockId?: string; incidentId?: string | null };
    if (!careClockId) {
      return res.status(400).json({ error: 'careClockId is required.' });
    }
    if (rejectDemoEntityWriteOutsideTraining(req, res, 'careclock_records', careClockId)) return;
    const incId = incidentId ?? null;
    const records = listCareClockRecords(incId);
    const record = records.find((r) => r.id === careClockId);
    if (!record) return res.status(404).json({ error: 'CareClock record not found.' });
    if (
      req.actor.role === 'hospital_staff' &&
      req.actor.user &&
      !isDemoSessionActor(req) &&
      !isCareClockRecordForUser(record, req.actor.user)
    ) {
      return res.status(403).json({ error: 'Access denied: CareClock record belongs to another hospital.' });
    }
    const deps = listFacilityDependencies(incId);
    const facs = listOperationalFacilities(incId);
    const roads = listRoadDisruptions(incId);
    const units = listRescueUnits(incId);
    const recommendation = computeCareClockUnitRecommendation({
      record,
      facilities: facs,
      dependencies: deps,
      units,
      roadDisruptions: roads,
    });
    logAuditEvent(req.actor.role, req.actor.name, 'workflow_recommend', record.id, `Evaluated CareGraph & RescueTrack recommendation for ${record.maskedPatientRef}`, {}, req.actor.user?.id ?? null);
    res.json({ recommendation });
  });

  app.post('/api/workflows/confirm-dispatch', requireRoles(['coordinator', 'hospital_incharge', 'admin']), (req, res) => {
    const { careClockId, careClockRecordId, unitId, targetFacilityId, targetFacilityName, note } = req.body as {
      careClockId?: string;
      careClockRecordId?: string;
      unitId?: string;
      targetFacilityId?: string | null;
      targetFacilityName?: string | null;
      incidentId?: string | null;
      note?: string;
    };
    const resolvedCcId = careClockRecordId || careClockId;
    if (!resolvedCcId || !unitId) {
      return res.status(400).json({ error: 'careClockId and unitId are required for coordinator confirmation.' });
    }
    if (rejectDemoEntityWriteOutsideTraining(req, res, 'careclock_records', resolvedCcId)) return;
    if (rejectDemoEntityWriteOutsideTraining(req, res, 'rescue_units', unitId)) return;
    try {
      const result = confirmWorkflowDispatch({
        careClockRecordId: resolvedCcId,
        unitId,
        targetFacilityId: targetFacilityId || '',
        targetFacilityName: targetFacilityName || 'Verified Receiving Hospital',
        actorRole: req.actor.role,
        actorName: req.actor.name,
        note,
      });
      logAuditEvent(
        req.actor.role,
        req.actor.name,
        'workflow_dispatch',
        result.careClockRecord.id,
        `Coordinator confirmed dispatch of ${result.unit.callSign} for ${result.careClockRecord.maskedPatientRef}`,
        { rescueRequestId: result.rescueRequest.id, targetFacilityName },
        req.actor.user?.id ?? null
      );
      return res.status(201).json(result);
    } catch (err) {
      return res.status(404).json({ error: err instanceof Error ? err.message : 'CareClock record or Rescue Unit not found.' });
    }
  });

  // ---------- RescueTrack ----------

  app.get('/api/rescuetrack/units', (req, res) => {
    const isDemo = isDemoSessionActor(req);
    const requestedIncidentId = typeof req.query.incidentId === 'string' ? req.query.incidentId : null;
    const incidentId = isDemo ? resolveDemoTrainingIncidentId(req, requestedIncidentId) : requestedIncidentId;
    const incident = incidentId ? getIncidentById(incidentId) : null;
    let units = listRescueUnits(incidentId).filter((u) => {
      if (isDemo) return Boolean(incidentId && u.incidentId === incidentId);
      return !(u.incidentId && u.incidentId.startsWith('TRN-')) || u.incidentId === incidentId;
    });
    if (req.actor.role === 'rescue_admin' && req.actor.user) {
      units = units.filter((u) =>
        isLocationInRescueAdminRegion(u.stateName, u.baseDistrict, req.actor.user!)
      );
    }
    const sanitized = units.map((u) => {
      const isTrainingUnit = Boolean(incident?.isTraining && u.incidentId?.startsWith('TRN-'));
      if (req.actor.role === 'citizen' && !isTrainingUnit) {
        return { ...u, lastLat: null, lastLng: null, lastLocationAt: null };
      }
      return u;
    });
    res.json({ units: sanitized });
  });

  app.post('/api/rescuetrack/units', requireRoles(['rescue_admin', 'coordinator', 'hospital_incharge', 'admin']), (req, res) => {
    const input = req.body as CreateRescueUnitInput;
    if (rejectDemoWriteOutsideTraining(req, res, input?.incidentId)) return;
    if (!input || !input.callSign || !input.unitType) {
      return res.status(400).json({ error: 'Call sign and unit type are required.' });
    }
    if (
      req.actor.role === 'rescue_admin' &&
      req.actor.user &&
      !isLocationInRescueAdminRegion(input.stateName, input.baseDistrict, req.actor.user)
    ) {
      return res.status(403).json({
        error: 'Access denied: cannot register rescue units outside your assigned region.',
      });
    }
    const unit = createRescueUnit(input, req.actor.name);
    logAuditEvent(req.actor.role, req.actor.name, 'rescue_unit', unit.id, `Registered unit ${unit.callSign}`, {}, req.actor.user?.id ?? null);
    res.status(201).json({ unit });
  });

  app.post('/api/rescuetrack/units/:id/gps', requireRoles(['responder', 'coordinator', 'admin']), (req, res) => {
    if (rejectDemoEntityWriteOutsideTraining(req, res, 'rescue_units', req.params.id)) return;
    const { gpsSharingAuthorised, lat, lng } = req.body || {};
    const unit = updateRescueUnitGps(
      req.params.id,
      Boolean(gpsSharingAuthorised),
      typeof lat === 'number' ? lat : null,
      typeof lng === 'number' ? lng : null
    );
    if (!unit) return res.status(404).json({ error: 'Unit not found.' });
    res.json({ unit });
  });

  app.patch('/api/rescuetrack/units/:id/status', requireRoles(['responder', 'rescue_admin', 'coordinator', 'hospital_incharge', 'admin']), (req, res) => {
    if (rejectDemoEntityWriteOutsideTraining(req, res, 'rescue_units', req.params.id)) return;
    const existingUnit = listRescueUnits(null).find((u) => u.id === req.params.id);
    if (!existingUnit) return res.status(404).json({ error: 'Unit not found.' });
    if (
      req.actor.role === 'rescue_admin' &&
      req.actor.user &&
      !isLocationInRescueAdminRegion(existingUnit.stateName, existingUnit.baseDistrict, req.actor.user)
    ) {
      return res.status(403).json({ error: 'Access denied: rescue unit is outside your assigned region.' });
    }
    const { status, oxygenUnitStatus } = req.body || {};
    if (!status && !oxygenUnitStatus) return res.status(400).json({ error: 'Unit status is required.' });
    const unit = updateRescueUnitStatus(req.params.id, { status, oxygenUnitStatus });
    if (!unit) return res.status(404).json({ error: 'Unit not found.' });
    logAuditEvent(req.actor.role, req.actor.name, 'rescue_unit', unit.id, `Updated unit ${unit.callSign} -> ${status || oxygenUnitStatus}`, {}, req.actor.user?.id ?? null);
    res.json({ unit });
  });

  app.get('/api/rescuetrack/requests', requireRoles(['hospital_incharge', 'rescue_admin', 'coordinator', 'responder', 'admin']), (req, res) => {
    const isDemo = isDemoSessionActor(req);
    const requestedIncidentId = typeof req.query.incidentId === 'string' ? req.query.incidentId : null;
    const incidentId = isDemo
      ? resolveDemoTrainingIncidentId(req, requestedIncidentId)
      : requestedIncidentId && requestedIncidentId.startsWith('TRN-') && req.actor.role === 'rescue_admin'
        ? null
        : requestedIncidentId;
    if (isDemo && !incidentId) {
      return res.json({ requests: [] });
    }
    let requests = listRescueRequestsForStaff(incidentId);
    if (!isDemo) {
      requests = requests.filter(
        (r) => !(r.incidentId && r.incidentId.startsWith('TRN-')) || r.incidentId === incidentId
      );
    }
    if (req.actor.role === 'rescue_admin' && req.actor.user) {
      requests = requests.filter((r) =>
        isLocationInRescueAdminRegion(r.stateName, r.district, req.actor.user!)
      );
    }
    res.json({ requests });
  });

  app.post('/api/rescuetrack/requests', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`rescue:${ip}`, 20, 5 * 60_000)) {
      return res.status(429).json({
        error: 'Rate limit reached for automated submissions. If this is an active life-threatening emergency, call 112 or 108 immediately.',
      });
    }
    const input = req.body as CreateRescueRequestInput;
    if (rejectDemoWriteOutsideTraining(req, res, input?.incidentId)) return;
    if (!input || !input.zoneName || !input.district || !input.category) {
      return res.status(400).json({ error: 'District, zone/landmark, and help category are required.' });
    }
    if (input.incidentId && input.incidentId.startsWith('TRN-')) {
      const trnInc = getIncidentById(input.incidentId);
      if (!trnInc?.isTraining) {
        return res.status(400).json({ error: 'Training simulation incident is no longer active.' });
      }
    }
    if (input.photoDataUrl && input.photoDataUrl.length > 1_500_000) {
      return res.status(400).json({ error: 'Attached photo exceeds 1 MB compressed limit.' });
    }
    const result = createRescueRequest(input, req.actor.role, req.actor.name);
    logAuditEvent(req.actor.role, req.actor.name, 'rescue_request', result.request.id, `Submitted ${result.request.referenceCode}`, {}, req.actor.user?.id ?? null);
    res.status(result.deduplicated ? 200 : 201).json(result);
  });

  app.post('/api/rescuetrack/track', (req, res) => {
    const { referenceCode, claimCode } = req.body || {};
    if (!referenceCode || !claimCode) {
      return res.status(400).json({ error: 'Reference code and claim code are required.' });
    }
    const found = trackRescueRequestByCitizenCode(String(referenceCode), String(claimCode));
    if (!found) {
      return res.status(404).json({ error: 'No RescueTrack request matches that Reference Code + Claim Code.' });
    }
    return res.json(found);
  });

  app.post('/api/rescuetrack/requests/:id/escalate', async (req, res) => {
    const { claimCode, reason, notifyPhone } = (req.body || {}) as {
      claimCode?: string;
      reason?: string;
      notifyPhone?: string;
    };
    const isStaffActor = ['hospital_staff', 'hospital_incharge', 'coordinator', 'responder', 'admin'].includes(
      req.actor.role
    );
    const result = escalateRescueRequest(
      req.params.id,
      { claimCode, reason, allowStaff: isStaffActor },
      req.actor.role,
      req.actor.name
    );
    if (!result) return res.status(404).json({ error: 'Rescue request not found.' });
    if (!result.authorized) {
      return res.status(403).json({ error: 'Valid claim PIN or staff authorization required to escalate.' });
    }
    logAuditEvent(
      req.actor.role,
      req.actor.name,
      'rescue_request',
      result.request.id,
      `Escalated ${result.request.referenceCode} to critical urgency`,
      { reason: reason || null },
      req.actor.user?.id ?? null
    );

    let notificationResult = null;
    if (notifyPhone && !isDemoSessionActor(req)) {
      notificationResult = await dispatchChannelNotification({
        channel: 'sms',
        recipientPhone: String(notifyPhone),
        templateType: 'rescue_escalation',
        messageText: `SURAKSHA RescueTrack ESCALATION ${result.request.referenceCode}: Critical assistance appeal logged.`,
      });
    }
    return res.json({ request: result.request, notificationResult });
  });

  app.patch('/api/rescuetrack/requests/:id/transition', requireRoles(['rescue_admin', 'coordinator', 'hospital_incharge', 'responder', 'admin']), async (req, res) => {
    if (rejectDemoEntityWriteOutsideTraining(req, res, 'rescue_requests', req.params.id)) return;
    const existing = getRescueRequestById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Rescue request not found.' });
    if (
      req.actor.role === 'rescue_admin' &&
      req.actor.user &&
      !isLocationInRescueAdminRegion(existing.stateName, existing.district, req.actor.user)
    ) {
      return res.status(403).json({
        error: 'Access denied: rescue request is outside your assigned region.',
      });
    }
    const { status, rejectionReason, assignedUnitId, targetFacilityId, targetFacilityName, responderLastLat, responderLastLng, notifyPhone } =
      req.body as {
        status: RequestStatus;
        rejectionReason?: string;
        assignedUnitId?: string;
        targetFacilityId?: string;
        targetFacilityName?: string;
        responderLastLat?: number;
        responderLastLng?: number;
        notifyPhone?: string;
      };
    if (req.actor.role === 'responder' && ['verified', 'rejected', 'unit_assigned'].includes(status)) {
      return res.status(403).json({ error: 'Field responders update en-route/on-scene/completed milestones; Coordinators verify & assign units.' });
    }
    const updated = updateRescueRequestTransition(
      req.params.id,
      { status, rejectionReason, assignedUnitId, targetFacilityId, targetFacilityName, responderLastLat, responderLastLng },
      req.actor.role,
      req.actor.name
    );
    if (!updated) return res.status(404).json({ error: 'Rescue request not found.' });
    logAuditEvent(req.actor.role, req.actor.name, 'rescue_request', updated.id, `Transitioned ${updated.referenceCode} -> ${status}`, {}, req.actor.user?.id ?? null);

    let notificationResult = null;
    if (notifyPhone && !isDemoSessionActor(req)) {
      notificationResult = await dispatchChannelNotification({
        channel: 'sms',
        recipientPhone: String(notifyPhone),
        templateType: 'rescue_status_update',
        messageText: `SURAKSHA RescueTrack ${updated.referenceCode}: status updated to ${status.replace(/_/g, ' ').toUpperCase()}.`,
      });
    }
    return res.json({ request: updated, notificationResult });
  });

  // ---------- Rescue Admin Unified Command Center & Road-Aware Assistance ----------

  async function loadScopedCommandCenterData(
    actorUser: StaffUser,
    trainingIncidentId?: string | null,
    scopeOverride?: { stateName?: string | null; districtName?: string | null }
  ): Promise<CommandCenterOverviewPayload> {
    const isDemo = isDemoUser(actorUser);
    const isNational = isNationalScopeUser(actorUser);
    const reqState = scopeOverride?.stateName?.trim() || null;
    const reqDistrict = scopeOverride?.districtName?.trim() || null;
    const effectiveState = isNational && reqState ? reqState : actorUser.stateName;
    const effectiveDistrict =
      reqDistrict && (isNational || isDemo || !reqState || reqState.toLowerCase() === String(actorUser.stateName || '').trim().toLowerCase())
        ? reqDistrict
        : actorUser.districtName;
    const effectiveUser: StaffUser = {
      ...actorUser,
      stateName: effectiveState || actorUser.stateName,
      districtName: effectiveDistrict || actorUser.districtName,
    };
    const effectiveIsNational = isNationalScopeUser(effectiveUser);
    const filterByRegion = <T extends { stateName?: string | null; district?: string | null; districtName?: string | null; baseDistrict?: string | null }>(
      items: T[]
    ): T[] => {
      if (actorUser.role !== 'rescue_admin' || effectiveIsNational) return items;
      return items.filter((item) =>
        isLocationInRescueAdminRegion(
          item.stateName,
          item.district ?? item.districtName ?? item.baseDistrict,
          effectiveUser
        )
      );
    };

    if (isDemo) {
      if (!trainingIncidentId) {
        return {
          generatedAt: new Date().toISOString(),
          regionScope: {
            stateName: effectiveUser.stateName || 'Uttarakhand',
            districtName: effectiveUser.districtName || 'Chamoli',
            isNationalScope: false,
          },
          roadDisruptions: [],
          supabaseRoadReportsPermissionDenied: false,
          rescueRequests: [],
          rescueUnits: [],
          nearbyHospitals: [],
        };
      }
      const trnRoads = filterByRegion(listRoadDisruptions(trainingIncidentId)).filter(
        (rd) => rd.incidentId === trainingIncidentId
      );
      const trnRequests = filterByRegion(listRescueRequestsForStaff(trainingIncidentId)).filter(
        (r) => r.incidentId === trainingIncidentId
      );
      const trnUnits = filterByRegion(listRescueUnits(trainingIncidentId)).filter(
        (u) => u.incidentId === trainingIncidentId
      );
      const trnHospitals = filterByRegion(listOperationalFacilities(trainingIncidentId, true)).filter(
        (f) => f.incidentId === trainingIncidentId
      );
      return {
        generatedAt: new Date().toISOString(),
        regionScope: {
          stateName: effectiveUser.stateName || 'Uttarakhand',
          districtName: effectiveUser.districtName || 'Chamoli',
          isNationalScope: false,
        },
        roadDisruptions: trnRoads,
        supabaseRoadReportsPermissionDenied: false,
        rescueRequests: trnRequests,
        rescueUnits: trnUnits,
        nearbyHospitals: trnHospitals,
      };
    }

    const sqliteRoads = filterByRegion(listRoadDisruptions(null)).filter(
      (rd) => !(rd.incidentId && rd.incidentId.startsWith('TRN-'))
    );
    const sbRoadsRes = await querySupabaseRoadDisruptions({
      state: effectiveIsNational ? null : effectiveUser.stateName,
      district:
        effectiveIsNational || !effectiveUser.districtName || effectiveUser.districtName.toLowerCase().includes('all')
          ? null
          : effectiveUser.districtName,
      limit: 50,
    }).catch(() => ({ connected: false, permissionDenied: false, records: [] as Record<string, unknown>[] }));

    const mergedRoads: RoadDisruption[] = [...sqliteRoads];
    const seenKeys = new Set(
      sqliteRoads.map((r) => `${r.roadName.trim().toLowerCase()}|${r.districtName.trim().toLowerCase()}`)
    );
    for (const row of sbRoadsRes.records || []) {
      const roadName = String(row.road_name || row.highway_name || row.title || '').trim();
      const dist = String(row.district || row.district_name || '').trim();
      const st = String(row.state || row.state_name || '').trim();
      if (!roadName || !isLocationInRescueAdminRegion(st, dist, effectiveUser)) continue;
      const key = `${roadName.toLowerCase()}|${dist.toLowerCase()}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      const lat = typeof row.latitude === 'number' ? row.latitude : Number(row.lat);
      const lng = typeof row.longitude === 'number' ? row.longitude : Number(row.lng);
      const coords =
        isValidIndiaCoordinate(lat, lng) ? [{ lat, lng }, { lat: lat + 0.004, lng: lng + 0.004 }] : [];
      mergedRoads.push({
        id: `SB-RD-${String(row.id ?? key)}`,
        incidentId: null,
        roadName,
        segmentLabel: String(row.segment_label || row.location || roadName),
        districtName: dist || effectiveUser.districtName,
        stateName: st || effectiveUser.stateName,
        obstructionType: 'Other',
        severity: String(row.severity || '').toLowerCase() === 'partial' ? 'partial' : 'blocked',
        pathCoords: coords,
        verificationStatus:
          (String(row.verification_status || '') as RoadDisruptionVerificationStatus) ||
          'Reported — awaiting verification',
        sourceName: String(row.source_name || 'Supabase Road Reports'),
        notes: String(row.notes || row.description || ''),
        reportedByName: String(row.reported_by || 'Field Report'),
        verifiedByName: row.verified_by ? String(row.verified_by) : null,
        reportedAt: String(row.reported_at || row.created_at || new Date().toISOString()),
        updatedAt: String(row.updated_at || row.created_at || new Date().toISOString()),
      });
    }

    const rescueRequests = filterByRegion(listRescueRequestsForStaff(null)).filter(
      (r) => !(r.incidentId && r.incidentId.startsWith('TRN-'))
    );
    const rescueUnits = filterByRegion(listRescueUnits(null)).filter(
      (u) => !(u.incidentId && u.incidentId.startsWith('TRN-'))
    );
    const nearbyHospitals = filterByRegion(listOperationalFacilities(null, false)).filter(
      (f) => !(f.incidentId && f.incidentId.startsWith('TRN-'))
    );

    return {
      generatedAt: new Date().toISOString(),
      regionScope: {
        stateName: effectiveUser.stateName || 'India',
        districtName: effectiveUser.districtName || 'All Districts',
        isNationalScope: effectiveIsNational,
      },
      roadDisruptions: mergedRoads,
      supabaseRoadReportsPermissionDenied: Boolean(sbRoadsRes.permissionDenied),
      rescueRequests,
      rescueUnits,
      nearbyHospitals,
    };
  }

  app.get('/api/command-center/overview', requireRoles(['rescue_admin', 'coordinator', 'admin']), async (req, res) => {
    if (!req.actor.user) {
      return res.status(403).json({ error: 'Verified account required.' });
    }
    const isDemo = isDemoSessionActor(req);
    const requestedIncidentId = typeof req.query.incidentId === 'string' ? req.query.incidentId : null;
    const trainingIncidentId = isDemo ? resolveDemoTrainingIncidentId(req, requestedIncidentId) : null;
    const reqState = typeof req.query.state === 'string' ? req.query.state : null;
    const reqDistrict = typeof req.query.district === 'string' ? req.query.district : null;
    const payload = await loadScopedCommandCenterData(req.actor.user, trainingIncidentId, {
      stateName: reqState,
      districtName: reqDistrict,
    });
    return res.json(payload);
  });

  app.get('/api/command-center/road-assist/:requestId', requireRoles(['rescue_admin', 'coordinator', 'admin']), async (req, res) => {
    if (!req.actor.user) {
      return res.status(403).json({ error: 'Verified account required.' });
    }
    const rescueReq = getRescueRequestById(req.params.requestId);
    if (!rescueReq) {
      return res.status(404).json({ error: 'Rescue request not found.' });
    }
    const isDemo = isDemoSessionActor(req);
    const isTrainingReq = Boolean(rescueReq.incidentId && rescueReq.incidentId.startsWith('TRN-'));
    if (isDemo && !isTrainingReq) {
      return res.status(403).json({ error: 'Demo session cannot access live rescue requests.' });
    }
    if (!isDemo && isTrainingReq) {
      return res.status(403).json({ error: 'Training simulation requests are isolated from live Command Center.' });
    }
    if (
      req.actor.role === 'rescue_admin' &&
      !isLocationInRescueAdminRegion(rescueReq.stateName, rescueReq.district, req.actor.user)
    ) {
      return res.status(403).json({ error: 'Access denied: rescue request is outside your assigned region.' });
    }

    const trainingIncidentId = isDemo
      ? resolveDemoTrainingIncidentId(req, rescueReq.incidentId)
      : null;
    const overview = await loadScopedCommandCenterData(req.actor.user, trainingIncidentId);
    const hasReqCoords = isValidIndiaCoordinate(rescueReq.lat, rescueReq.lng);

    const minDistToRoadKm = (rd: RoadDisruption): number | null => {
      if (!hasReqCoords || !Array.isArray(rd.pathCoords) || rd.pathCoords.length === 0) return null;
      let best: number | null = null;
      for (const pt of rd.pathCoords) {
        if (!isValidIndiaCoordinate(pt.lat, pt.lng)) continue;
        const d = haversineDistanceKm(rescueReq.lat!, rescueReq.lng!, pt.lat, pt.lng);
        if (best === null || d < best) best = d;
      }
      return best !== null ? Math.round(best * 10) / 10 : null;
    };

    const classifyRoadSeverity = (
      rd: RoadDisruption
    ): 'confirmed_blocked' | 'partial_caution' | 'cleared' | 'reported_unverified' => {
      if (rd.verificationStatus === 'Reopened') return 'cleared';
      if (rd.verificationStatus === 'Confirmed blocked') return 'confirmed_blocked';
      if (rd.verificationStatus === 'Partially disrupted' || rd.severity === 'partial' || rd.severity === 'caution') {
        return 'partial_caution';
      }
      return 'reported_unverified';
    };

    const nearbyBlockages = overview.roadDisruptions
      .map((rd) => {
        const dist = minDistToRoadKm(rd);
        const sev = classifyRoadSeverity(rd);
        const hasVerifiedAlt =
          Boolean(rd.verifiedByName) &&
          Boolean(rd.alternateRouteLabel?.trim()) &&
          Array.isArray(rd.alternatePathCoords) &&
          rd.alternatePathCoords.length >= 2 &&
          rd.alternatePathCoords.every((p) => isValidIndiaCoordinate(p.lat, p.lng));
        return {
          disruption: rd,
          distanceKm: dist,
          severityStatus: sev,
          hasVerifiedAlternateRoute: hasVerifiedAlt,
        };
      })
      .filter((item) => {
        if (item.distanceKm !== null) return item.distanceKm <= 40;
        return (
          item.disruption.districtName.trim().toLowerCase() === rescueReq.district.trim().toLowerCase() ||
          item.disruption.stateName.trim().toLowerCase() === rescueReq.stateName.trim().toLowerCase()
        );
      })
      .sort((a, b) => {
        if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
        if (a.distanceKm !== null) return -1;
        if (b.distanceKm !== null) return 1;
        return 0;
      });

    // Strictly build verified alternate routes ONLY from explicitly verified alternatePathCoords
    // Never recommend any confirmed blocked road segment itself as safe.
    const verifiedAlternateRoutes = nearbyBlockages
      .filter((item) => item.hasVerifiedAlternateRoute && item.severityStatus !== 'cleared')
      .map((item) => ({
        disruptionId: item.disruption.id,
        roadName: item.disruption.roadName,
        alternateRouteLabel: item.disruption.alternateRouteLabel!,
        alternatePathCoords: item.disruption.alternatePathCoords!,
        verifiedByName: item.disruption.verifiedByName!,
        updatedAt: item.disruption.updatedAt,
      }));

    const confirmedBlockedCount = nearbyBlockages.filter((b) => b.severityStatus === 'confirmed_blocked').length;
    const routeVerificationAvailable = verifiedAlternateRoutes.length > 0;
    const routeSafetyNotice = routeVerificationAvailable
      ? `${verifiedAlternateRoutes.length} verified alternate corridor(s) recorded by field/command authority. ${confirmedBlockedCount} confirmed blocked road(s) excluded from routing.`
      : confirmedBlockedCount > 0
        ? `Route verification unavailable for alternate bypasses — ${confirmedBlockedCount} confirmed blocked road(s) nearby are strictly excluded. Verify safe passage with field units before dispatch.`
        : 'Route verification unavailable — no pre-verified alternate corridors recorded for this incident zone. Confirm field road conditions before dispatch.';

    const candidateUnits = overview.rescueUnits
      .map((u) => {
        const hasUnitGps = u.gpsSharingAuthorised && isValidIndiaCoordinate(u.lastLat, u.lastLng);
        const dist =
          hasUnitGps && hasReqCoords
            ? Math.round(haversineDistanceKm(u.lastLat!, u.lastLng!, rescueReq.lat!, rescueReq.lng!) * 10) / 10
            : null;
        const gpsFreshness: 'live' | 'stale' | 'unavailable' = !hasUnitGps
          ? 'unavailable'
          : u.lastLocationAt && Date.now() - Date.parse(u.lastLocationAt) <= 30 * 60_000
            ? 'live'
            : 'stale';
        const nearBlocked =
          hasUnitGps &&
          nearbyBlockages.some(
            (b) =>
              b.severityStatus === 'confirmed_blocked' &&
              b.disruption.pathCoords.some(
                (pt) => isValidIndiaCoordinate(pt.lat, pt.lng) && haversineDistanceKm(u.lastLat!, u.lastLng!, pt.lat, pt.lng) <= 5
              )
          );
        return {
          unit: u,
          distanceKm: dist,
          gpsFreshness,
          warningNote: nearBlocked ? 'Unit GPS is within 5 km of a confirmed road blockage.' : null,
        };
      })
      .sort((a, b) => {
        const aAvail = a.unit.status === 'available' ? 0 : 1;
        const bAvail = b.unit.status === 'available' ? 0 : 1;
        if (aAvail !== bAvail) return aAvail - bAvail;
        if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
        return 0;
      });

    const candidateHospitals = overview.nearbyHospitals
      .filter((fac) => fac.operationalStatus !== 'offline')
      .map((fac) => ({
        facility: fac,
        distanceKm:
          hasReqCoords && isValidIndiaCoordinate(fac.lat, fac.lng)
            ? Math.round(haversineDistanceKm(rescueReq.lat!, rescueReq.lng!, fac.lat, fac.lng) * 10) / 10
            : null,
      }))
      .sort((a, b) => {
        if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
        return 0;
      });

    const payload: RoadAwareAssistancePayload = {
      request: rescueReq,
      regionScope: overview.regionScope,
      nearbyBlockages,
      verifiedAlternateRoutes,
      routeVerificationAvailable,
      routeSafetyNotice,
      candidateUnits,
      candidateHospitals,
    };

    return res.json(payload);
  });

  // ---------- FamilyLink ----------

  app.get('/api/familylink/cases', requireRoles(['hospital_incharge', 'coordinator', 'admin']), (req, res) => {
    const incidentId = typeof req.query.incidentId === 'string' ? req.query.incidentId : null;
    const cases = listFamilyCasesForStaff(incidentId);
    const missing = cases.filter((c) => c.caseType === 'missing_person' && c.status !== 'reunified');
    const rescued = cases.filter((c) => (c.caseType === 'rescued_person' || c.caseType === 'i_am_safe') && c.status !== 'reunified');

    const candidateSuggestions: FamilyLinkCandidateSuggestion[] = [];
    for (const m of missing) {
      for (const r of rescued) {
        const reasons: string[] = [];
        if (m.district.toLowerCase() === r.district.toLowerCase()) reasons.push(`Same district (${m.district})`);
        if (m.ageBand === r.ageBand && m.ageBand !== 'Unknown') reasons.push(`Matching age band (${m.ageBand})`);
        const mTokens = new Set(m.nonSensitiveDescriptors.toLowerCase().split(/\W+/).filter((w) => w.length > 3));
        const overlap = r.nonSensitiveDescriptors
          .toLowerCase()
          .split(/\W+/)
          .filter((w) => w.length > 3 && mTokens.has(w));
        if (overlap.length > 0) reasons.push(`Descriptor overlap: ${Array.from(new Set(overlap)).slice(0, 3).join(', ')}`);
        if (reasons.length >= 2) {
          candidateSuggestions.push({
            missingCaseId: m.id,
            rescuedCaseId: r.id,
            missingTrackingCode: m.trackingCode,
            rescuedTrackingCode: r.trackingCode,
            matchReasons: reasons,
            disclaimer: 'Non-authoritative hint only — Coordinator human identity verification required before notification.',
          });
        }
      }
    }

    res.json({ cases, candidateSuggestions });
  });

  app.post('/api/familylink/cases', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`family:${ip}`, 15, 5 * 60_000)) {
      return res.status(429).json({ error: 'Too many submissions from this IP. Please retry shortly.' });
    }
    const input = req.body as CreateFamilyLinkCaseInput;
    if (rejectDemoWriteOutsideTraining(req, res, input?.incidentId)) return;
    if (!input || !input.maskedSubjectRef || !input.district || !input.lastKnownLocation) {
      return res.status(400).json({ error: 'Masked reference, district, and last known location are required.' });
    }
    if (input.caseType === 'rescued_person' && req.actor.role === 'citizen') {
      return res.status(403).json({ error: 'Rescued person intake is restricted to Hospital Staff, In-charge, or Coordinators.' });
    }
    const created = createFamilyCase(input, req.actor.role, req.actor.name);
    logAuditEvent(req.actor.role, req.actor.name, 'familylink', created.familyCase.id, `Registered ${created.familyCase.trackingCode}`, {}, req.actor.user?.id ?? null);
    res.status(created.deduplicated ? 200 : 201).json(created);
  });

  app.post('/api/familylink/safe-checkin', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`safe-checkin:${ip}`, 25, 5 * 60_000)) {
      return res.status(429).json({ error: 'Rate limit reached for safety check-ins. Retry shortly.' });
    }
    const input = req.body as CreateFamilyLinkCaseInput;
    if (rejectDemoWriteOutsideTraining(req, res, input?.incidentId)) return;
    if (!input || !input.maskedSubjectRef || !input.district || !input.lastKnownLocation) {
      return res.status(400).json({ error: 'Initials/masked reference, district, and safe location are required.' });
    }
    if (input.photoDataUrl && input.photoDataUrl.length > 1_500_000) {
      return res.status(400).json({ error: 'Attached photo exceeds 1 MB compressed limit.' });
    }
    const created = createFamilyCase(
      {
        ...input,
        caseType: 'i_am_safe',
        nonSensitiveDescriptors: input.nonSensitiveDescriptors || 'Self-reported I Am Safe status check-in',
      },
      req.actor.role,
      req.actor.name
    );
    logAuditEvent(req.actor.role, req.actor.name, 'familylink_safe', created.familyCase.id, `Registered I Am Safe check-in ${created.familyCase.trackingCode}`, {}, req.actor.user?.id ?? null);
    res.status(created.deduplicated ? 200 : 201).json(created);
  });

  app.post('/api/familylink/track', (req, res) => {
    const { trackingCode, claimCode } = req.body || {};
    if (!trackingCode || !claimCode) {
      return res.status(400).json({ error: 'Tracking code and claim code are required.' });
    }
    const found = trackFamilyCaseByCitizenCode(String(trackingCode), String(claimCode));
    if (!found) {
      return res.status(404).json({ error: 'No FamilyLink inquiry matches that Tracking Code + Claim Code.' });
    }
    return res.json({ familyCase: found });
  });

  app.patch('/api/familylink/cases/:id/transition', requireRoles(['coordinator', 'hospital_incharge', 'admin']), async (req, res) => {
    if (rejectDemoEntityWriteOutsideTraining(req, res, 'familylink_cases', req.params.id)) return;
    const { status, linkedCandidateCaseId, candidateMatchNote, notifyPhone, channel } = req.body as {
      status: FamilyLinkStatus;
      linkedCandidateCaseId?: string;
      candidateMatchNote?: string;
      notifyPhone?: string;
      channel?: 'sms' | 'whatsapp';
    };
    if (status === 'verified_match' && req.actor.role !== 'coordinator' && req.actor.role !== 'admin') {
      return res.status(403).json({ error: 'Human identity match sign-off requires District Coordinator or System Admin.' });
    }
    const updated = transitionFamilyCase(
      req.params.id,
      {
        status,
        linkedCandidateCaseId,
        candidateMatchNote,
        markNotificationSent: status === 'family_notified',
      },
      req.actor.role,
      req.actor.name
    );
    if (!updated) return res.status(404).json({ error: 'FamilyLink case not found.' });
    logAuditEvent(req.actor.role, req.actor.name, 'familylink', updated.id, `Transitioned ${updated.trackingCode} -> ${status}`, {}, req.actor.user?.id ?? null);

    let notificationResult = null;
    if (status === 'family_notified' && notifyPhone && updated.consentForNotification && !isDemoSessionActor(req)) {
      notificationResult = await dispatchChannelNotification({
        channel: channel === 'whatsapp' ? 'whatsapp' : 'sms',
        recipientPhone: String(notifyPhone),
        templateType: 'familylink_verified_notification',
        messageText: `SURAKSHA FamilyLink (${updated.trackingCode}): Authorised staff verified a match update. Contact your DDMA 1070 / EOC verification desk.`,
      });
    }
    return res.json({ familyCase: updated, notificationResult });
  });

  // ---------- Top 10 Needs Attention & Handover Report ----------

  app.get('/api/priorities/top10', async (req, res) => {
    const isDemo = isDemoSessionActor(req);
    const requestedIncidentId = typeof req.query.incidentId === 'string' ? req.query.incidentId : null;
    const incidentId = isDemo
      ? resolveDemoTrainingIncidentId(req, requestedIncidentId)
      : requestedIncidentId && requestedIncidentId.startsWith('TRN-')
        ? null
        : requestedIncidentId;
    const incident = incidentId ? getIncidentById(incidentId) : null;
    const requests = req.actor.user ? listRescueRequestsForStaff(incidentId) : [];
    const deps = listFacilityDependencies(incidentId);
    const facs = listOperationalFacilities(incidentId);
    const roads = listRoadDisruptions(incidentId).filter(
      (rd) => isDemo || !(rd.incidentId && rd.incidentId.startsWith('TRN-'))
    );
    const ccRecords =
      req.actor.user &&
      ['hospital_staff', 'hospital_incharge', 'coordinator', 'admin'].includes(req.actor.role)
        ? listCareClockRecords(incidentId)
        : [];
    const alerts = computeCareClockAlerts(ccRecords, deps, facs, roads, incident?.severity);
    const familyCases = req.actor.user ? listFamilyCasesForStaff(incidentId) : [];
    const sourcesPayload = await fetchIndiaSourcesPayload(incident, facs.length);
    const top10 = computeTop10Priorities({
      incident,
      requests,
      careClockAlerts: alerts,
      dependencies: deps,
      sachetAlerts: sourcesPayload.matchedIncidentAlerts.length > 0 ? sourcesPayload.matchedIncidentAlerts : sourcesPayload.sachetAlerts,
      roadDisruptions: roads,
      familyCases,
    });
    res.json({ top10 });
  });

  app.post('/api/priorities/:entityId/ack', requireRoles(['hospital_staff', 'hospital_incharge', 'coordinator', 'responder', 'admin']), (req, res) => {
    acknowledgeTop10Item(req.params.entityId, req.actor.name);
    res.json({ ok: true, acknowledgedBy: req.actor.name, acknowledgedAt: new Date().toISOString() });
  });

  app.post('/api/priorities/:entityId/action', requireRoles(['hospital_staff', 'hospital_incharge', 'coordinator', 'responder', 'admin']), (req, res) => {
    const { actionState, assignedTeam, note } = req.body as {
      actionState: Top10ActionState;
      assignedTeam?: string;
      note?: string;
    };
    if (!['open', 'acknowledged', 'assigned', 'escalated', 'closed'].includes(actionState)) {
      return res.status(400).json({ error: 'Invalid Top 10 action state.' });
    }
    recordTop10Action(req.params.entityId, actionState, req.actor.name, assignedTeam, note);
    logAuditEvent(req.actor.role, req.actor.name, 'top10_priority', req.params.entityId, `Top 10 priority ${actionState}`, { assignedTeam, note }, req.actor.user?.id ?? null);
    res.json({
      ok: true,
      actionState,
      actorName: req.actor.name,
      assignedTeam: assignedTeam ?? null,
      note: note ?? null,
      updatedAt: new Date().toISOString(),
    });
  });

  app.get('/api/reports/handover', requireRoles(['rescue_admin', 'hospital_incharge', 'coordinator', 'admin']), async (req, res) => {
    const incidentId = typeof req.query.incidentId === 'string' ? req.query.incidentId : null;
    const incident = incidentId ? getIncidentById(incidentId) : null;
    const facs = listOperationalFacilities(incidentId);
    const deps = listFacilityDependencies(incidentId);
    const roads = listRoadDisruptions(incidentId);
    const cc = listCareClockRecords(incidentId);
    const alerts = computeCareClockAlerts(cc, deps, facs, roads, incident?.severity);
    const requests = listRescueRequestsForStaff(incidentId);
    const units = listRescueUnits(incidentId);
    const familyCases = listFamilyCasesForStaff(incidentId);
    const sourcesPayload = await fetchIndiaSourcesPayload(incident, facs.length);
    const top10 = computeTop10Priorities({
      incident,
      requests,
      careClockAlerts: alerts,
      dependencies: deps,
      sachetAlerts: sourcesPayload.matchedIncidentAlerts.length > 0 ? sourcesPayload.matchedIncidentAlerts : sourcesPayload.sachetAlerts,
      roadDisruptions: roads,
      familyCases,
    });
    const report = buildHandoverSummary({
      actorName: req.actor.name,
      actorRole: req.actor.role,
      incident,
      sourcesPayload,
      facilities: facs,
      dependencies: deps,
      careClock: cc,
      careClockAlerts: alerts,
      requests,
      units,
      familyCases,
      top10,
      roadDisruptions: roads,
    });
    res.json({ report });
  });

  app.get('/api/reports/situation', async (req, res) => {
    const requestedIncidentId = typeof req.query.incidentId === 'string' && req.query.incidentId.trim() ? req.query.incidentId.trim() : null;
    const requestedState = typeof req.query.state === 'string' && req.query.state.trim() ? req.query.state.trim() : null;
    const requestedDistrict = typeof req.query.district === 'string' && req.query.district.trim() ? req.query.district.trim() : null;
    const rawRange = typeof req.query.dateRange === 'string' ? req.query.dateRange : 'all';
    const dateRange: 'all' | '24h' | '7d' = rawRange === '24h' || rawRange === '7d' ? rawRange : 'all';

    const nonTrainingIncidents = listIncidents(false);
    const requestedIncident = requestedIncidentId ? getIncidentById(requestedIncidentId) : null;
    const activeInc = requestedIncident || (!requestedState && !requestedDistrict ? nonTrainingIncidents[0] || null : null);

    const stateName = requestedState || activeInc?.stateName || null;
    const districtName = requestedDistrict || activeInc?.districtName || null;
    const scopedIncidentId = activeInc?.id || null;
    const isTraining = Boolean(activeInc?.isTraining);
    const isStaffView = req.actor.role !== 'citizen' || isTraining;

    const cutoffMs =
      dateRange === '24h'
        ? Date.now() - 24 * 3600_000
        : dateRange === '7d'
          ? Date.now() - 7 * 24 * 3600_000
          : 0;
    const inDateRange = (iso: string | null | undefined): boolean => {
      if (cutoffMs === 0) return true;
      if (!iso) return true;
      const t = Date.parse(iso);
      return Number.isNaN(t) ? true : t >= cutoffMs;
    };

    const norm = (v?: string | null) => (v || '').trim().toLowerCase().replace(/&/g, 'and');
    const matchesScope = (st?: string | null, dist?: string | null, incId?: string | null): boolean => {
      if (scopedIncidentId && incId === scopedIncidentId) return true;
      if (isTraining) return Boolean(scopedIncidentId && incId === scopedIncidentId);
      if (districtName && dist) return norm(dist).includes(norm(districtName)) || norm(districtName).includes(norm(dist));
      if (stateName && st) return norm(st).includes(norm(stateName)) || norm(stateName).includes(norm(st));
      return !districtName && !stateName;
    };

    const scopeLat = activeInc?.lat ?? null;
    const scopeLng = activeInc?.lng ?? null;

    // Parallel external + Supabase reads (non-blocking fallbacks)
    const opFacilities = listOperationalFacilities(scopedIncidentId, isTraining);
    const [
      sourcesPayload,
      wxForecast,
      sbWeather,
      cwcRes,
      distContext,
      archivedAlertsRes,
      sbLiveObsRes,
      sbRoadProbe,
      mapHospitalsRes,
    ] = await Promise.all([
      fetchIndiaSourcesPayload(activeInc, opFacilities.length),
      scopeLat != null && scopeLng != null
        ? fetchOpenMeteoForecast(scopeLat, scopeLng, districtName ? `${districtName}, ${stateName || ''}` : stateName || 'India').catch(() => null)
        : Promise.resolve(null),
      queryLiveWeatherForecasts({ state: stateName, district: districtName, limit: 28 }),
      stateName || districtName
        ? queryCwcTelemetry({ state: stateName, district: districtName, limit: 120 })
        : queryCwcTelemetry({ limit: 60 }),
      stateName && districtName
        ? getDistrictReferenceContext({ stateName, districtName, includeBoundary: true }).catch(() => null)
        : Promise.resolve(null),
      queryDisasterAlertArchive({ state: stateName, limit: 20 }),
      queryLiveHazardObservations({ limit: 45 }),
      querySupabaseRoadDisruptions({ state: stateName, district: districtName, limit: 25 }),
      queryFacilityMapPoints({
        state: stateName,
        district: districtName,
        centerLat: scopeLat,
        centerLng: scopeLng,
        radiusKm: 40,
        limit: 30,
      }),
    ]);

    // 1. Road Impact (operational SQLite + optional Supabase probe)
    const rawDisruptions = listRoadDisruptions(scopedIncidentId, {
      stateName,
      districtName,
    }).filter((rd) => inDateRange(rd.updatedAt || rd.reportedAt));

    const roadCounts = {
      total: rawDisruptions.length,
      confirmed: rawDisruptions.filter(
        (r) => r.verificationStatus === 'Confirmed blocked' || r.verificationStatus === 'Partially disrupted'
      ).length,
      partial: rawDisruptions.filter((r) => r.verificationStatus === 'Partially disrupted').length,
      cleared: rawDisruptions.filter((r) => r.verificationStatus === 'Reopened').length,
      reportedUnverified: rawDisruptions.filter(
        (r) =>
          r.verificationStatus === 'Reported blocked' ||
          r.verificationStatus === 'Reported — awaiting verification' ||
          r.verificationStatus === 'Under verification' ||
          r.verificationStatus === 'Unknown'
      ).length,
    };

    // Nearby hospitals for road map (operational SQLite + directory map points, capped cleanly)
    const nearbyHospitals: FacilityMapPoint[] = [];
    const seenHospitalNames = new Set<string>();
    for (const f of opFacilities) {
      if (!isValidIndiaCoordinate(f.lat, f.lng)) continue;
      if (districtName && !norm(f.districtName).includes(norm(districtName)) && !norm(stateName).includes(norm(f.stateName))) continue;
      const key = norm(f.name);
      if (seenHospitalNames.has(key)) continue;
      seenHospitalNames.add(key);
      nearbyHospitals.push({
        id: f.id,
        sourceKey: 'operational',
        name: f.name,
        facilityType: f.facilityType,
        category: 'hospital',
        stateName: f.stateName,
        districtName: f.districtName,
        lat: f.lat,
        lng: f.lng,
        distanceKm: scopeLat != null && scopeLng != null ? Math.round(haversineDistanceKm(scopeLat, scopeLng, f.lat, f.lng) * 10) / 10 : null,
        address: f.address,
        phone: f.phone,
        hasCapacityReport: f.icuBedsAvailable != null,
        totalBedsReported: f.icuBedsTotal ?? f.directoryTotalBeds ?? null,
        vacantBedsReported: f.icuBedsAvailable ?? null,
        sourceLabel: f.verificationStatus === 'Verified' ? 'Verified SURAKSHA Hospital' : 'Operational Facility',
        verificationStatus: f.verificationStatus,
        oxygenStatus: f.oxygenStatus,
        dialysisStatus: f.dialysisStatus,
        icuBedsAvailable: f.icuBedsAvailable,
      });
    }
    for (const mp of mapHospitalsRes.points || []) {
      const key = norm(mp.name);
      if (seenHospitalNames.has(key)) continue;
      seenHospitalNames.add(key);
      nearbyHospitals.push(mp);
      if (nearbyHospitals.length >= 25) break;
    }

    // 2. Rescue Operations (strictly no PII / no phone numbers)
    const allUnits = listRescueUnits(scopedIncidentId);
    const unitMap = new Map(allUnits.map((u) => [u.id, u]));
    const rawRequests = listRescueRequestsForStaff(scopedIncidentId).filter((r) => {
      if (!inDateRange(r.updatedAt || r.createdAt)) return false;
      return matchesScope(r.stateName, r.district, r.incidentId);
    });

    const mapRescueToItem = (reqItem: (typeof rawRequests)[number]): SituationRescueItem => {
      const unit = reqItem.assignedUnitId ? unitMap.get(reqItem.assignedUnitId) || null : null;
      const st = reqItem.status;
      let milestoneStep: 1 | 2 | 3 | 4 | 5 = 1;
      let arrivalLabel: SituationRescueItem['arrivalLabel'] = 'Awaiting Assignment';
      if (st === 'completed') {
        milestoneStep = 5;
        arrivalLabel = 'Arrived';
      } else if (st === 'on_scene') {
        milestoneStep = 4;
        arrivalLabel = 'Arrived';
      } else if (st === 'en_route' || st === 'dispatched') {
        milestoneStep = 3;
        arrivalLabel = 'En Route / In Progress';
      } else if (st === 'unit_assigned') {
        milestoneStep = 2;
        arrivalLabel = 'Assigned — Not Yet En Route';
      } else if (st === 'rejected') {
        milestoneStep = 1;
        arrivalLabel = 'Rejected / Closed';
      }

      const findAuditTs = (keywords: string[]): string | null => {
        const hit = reqItem.auditHistory?.find((a) =>
          keywords.some((kw) => `${a.action} ${a.note || ''}`.toLowerCase().includes(kw))
        );
        return hit?.timestamp || null;
      };

      const hasValidGps =
        Boolean(unit?.gpsSharingAuthorised) &&
        isValidIndiaCoordinate(reqItem.responderLastLat ?? unit?.lastLat, reqItem.responderLastLng ?? unit?.lastLng);

      const unitLastLat = hasValidGps ? (reqItem.responderLastLat ?? unit?.lastLat ?? null) : null;
      const unitLastLng = hasValidGps ? (reqItem.responderLastLng ?? unit?.lastLng ?? null) : null;
      const unitLastLocationAt = hasValidGps ? (reqItem.responderLocationAt ?? unit?.lastLocationAt ?? null) : null;

      return {
        id: reqItem.id,
        referenceCode: reqItem.referenceCode,
        category: reqItem.category,
        urgency: reqItem.urgency,
        status: reqItem.status,
        peopleCount: reqItem.peopleCount,
        zoneName: reqItem.zoneName,
        district: reqItem.district,
        stateName: reqItem.stateName,
        lat: reqItem.lat,
        lng: reqItem.lng,
        submittedAt: reqItem.createdAt,
        updatedAt: reqItem.updatedAt,
        assignedUnitId: reqItem.assignedUnitId ?? null,
        assignedUnitCallSign: unit?.callSign ?? null,
        assignedUnitType: unit?.unitType ?? null,
        targetFacilityName: reqItem.targetFacilityName ?? null,
        unitGpsAuthorised: hasValidGps,
        unitLastLat,
        unitLastLng,
        unitLastLocationAt,
        milestoneStep,
        arrivalLabel,
        timeline: [
          {
            step: 1,
            label: 'Request Received',
            reached: milestoneStep >= 1,
            current: milestoneStep === 1,
            timestamp: reqItem.createdAt,
          },
          {
            step: 2,
            label: 'Unit Assigned',
            reached: milestoneStep >= 2,
            current: milestoneStep === 2,
            timestamp: findAuditTs(['unit_assigned', 'assigned']) || (milestoneStep >= 2 ? reqItem.updatedAt : null),
          },
          {
            step: 3,
            label: 'En Route',
            reached: milestoneStep >= 3,
            current: milestoneStep === 3,
            timestamp: findAuditTs(['en_route', 'dispatched']) || (milestoneStep >= 3 ? reqItem.updatedAt : null),
          },
          {
            step: 4,
            label: 'Arrived',
            reached: milestoneStep >= 4,
            current: milestoneStep === 4,
            timestamp: findAuditTs(['on_scene', 'arrived']) || (milestoneStep >= 4 ? reqItem.updatedAt : null),
          },
          {
            step: 5,
            label: 'Completed',
            reached: milestoneStep >= 5,
            current: milestoneStep === 5,
            timestamp: findAuditTs(['completed']) || (milestoneStep >= 5 ? reqItem.updatedAt : null),
          },
        ],
      };
    };

    const mappedRescueItems = rawRequests.map(mapRescueToItem);
    const rescueKpis = {
      total: mappedRescueItems.length,
      submitted: mappedRescueItems.filter((r) => r.status === 'submitted' || r.status === 'verified').length,
      assigned: mappedRescueItems.filter((r) => r.status === 'unit_assigned').length,
      enRoute: mappedRescueItems.filter((r) => r.status === 'dispatched' || r.status === 'en_route').length,
      arrived: mappedRescueItems.filter((r) => r.status === 'on_scene').length,
      completed: mappedRescueItems.filter((r) => r.status === 'completed').length,
      restrictedForCitizen: !isStaffView,
    };

    // 3. FamilyLink & Welfare Requests (strictly non-PII, never assumes reunified without confirmation)
    const rawFamily = listFamilyCasesForStaff(scopedIncidentId).filter((c) => {
      if (!inDateRange(c.updatedAt || c.createdAt)) return false;
      return matchesScope(c.stateName, c.district, c.incidentId);
    });

    const mapFamilyStage = (status: FamilyLinkStatus): FamilyWelfareUiStage => {
      if (status === 'reunified' || status === 'closed') return 'Resolved';
      if (status === 'family_notified') return 'Contact established';
      if (status === 'candidate_matched' || status === 'human_verification_pending' || status === 'verified_match') {
        return 'Match found';
      }
      if (status === 'under_review') return 'Awaiting response';
      return 'Received';
    };

    const mappedFamily: SituationFamilyItem[] = rawFamily.map((c) => {
      const stage = mapFamilyStage(c.status);
      const requestType: SituationFamilyItem['requestType'] =
        c.caseType === 'i_am_safe'
          ? 'I Am Safe'
          : c.caseType === 'rescued_person'
            ? 'Rescued / Welfare Intake'
            : 'Find Family';
      return {
        id: c.id,
        trackingCode: c.trackingCode,
        requestType,
        locationLabel: c.lastKnownLocation,
        district: c.district,
        stateName: c.stateName,
        submittedAt: c.createdAt,
        updatedAt: c.updatedAt,
        rawStatus: c.status,
        stage,
        matchFound: ['candidate_matched', 'human_verification_pending', 'verified_match', 'family_notified', 'reunified'].includes(c.status),
        contactEstablished: c.status === 'family_notified' || c.status === 'reunified',
        resolved: c.status === 'reunified' || c.status === 'closed',
        reunifiedConfirmed: c.status === 'reunified',
        humanVerifiedAt: c.humanVerifiedAt ?? null,
      };
    });

    // Include medical/family support rescue requests in welfare overview when appropriate
    for (const r of rawRequests) {
      if (r.category === 'Medicine / maternal care' || r.category === 'Food / water / shelter') {
        const stage: FamilyWelfareUiStage =
          r.status === 'completed'
            ? 'Resolved'
            : r.status === 'on_scene' || r.status === 'en_route'
              ? 'Contact established'
              : r.status === 'submitted'
                ? 'Received'
                : 'Awaiting response';
        mappedFamily.push({
          id: `rescue-support-${r.id}`,
          trackingCode: r.referenceCode,
          requestType: 'Medical / Family Support',
          locationLabel: r.zoneName,
          district: r.district,
          stateName: r.stateName,
          submittedAt: r.createdAt,
          updatedAt: r.updatedAt,
          rawStatus: r.status,
          stage,
          matchFound: false,
          contactEstablished: r.status === 'on_scene' || r.status === 'completed',
          resolved: r.status === 'completed',
          reunifiedConfirmed: false,
          humanVerifiedAt: null,
        });
      }
    }

    const familyKpis = {
      total: mappedFamily.length,
      iAmSafe: mappedFamily.filter((f) => f.requestType === 'I Am Safe').length,
      findFamily: mappedFamily.filter((f) => f.requestType === 'Find Family').length,
      assistanceRequests: mappedFamily.filter(
        (f) => f.requestType === 'Medical / Family Support' || f.requestType === 'Rescued / Welfare Intake'
      ).length,
      confirmedSafe: mappedFamily.filter(
        (f) => f.requestType === 'I Am Safe' || f.reunifiedConfirmed
      ).length,
      received: mappedFamily.filter((f) => f.stage === 'Received').length,
      awaiting: mappedFamily.filter((f) => f.stage === 'Awaiting response').length,
      matched: mappedFamily.filter((f) => f.stage === 'Match found').length,
      contacted: mappedFamily.filter((f) => f.stage === 'Contact established').length,
      resolved: mappedFamily.filter((f) => f.stage === 'Resolved').length,
      restrictedForCitizen: !isStaffView,
    };

    // 4. Hazard Outlook — Flood & Earthquake
    const allSachet =
      sourcesPayload.matchedIncidentAlerts.length > 0
        ? sourcesPayload.matchedIncidentAlerts
        : sourcesPayload.sachetAlerts.filter((a) =>
            stateName || districtName
              ? matchesScope(a.areaDescription, a.areaDescription, null)
              : true
          );

    const floodWarnings = allSachet.filter((a) => {
      const text = `${a.disasterType} ${a.warningMessage}`.toLowerCase();
      return text.includes('flood') || text.includes('rain') || text.includes('cyclone') || text.includes('storm') || text.includes('thunder') || text.includes('river');
    });
    const seismicAlerts = allSachet.filter((a) => {
      const text = `${a.disasterType} ${a.warningMessage}`.toLowerCase();
      return text.includes('earth') || text.includes('seismic') || text.includes('tsunami');
    });

    const scopedImdWarnings = (sourcesPayload.imdWarnings || []).filter((w) =>
      stateName || districtName ? matchesScope(w.stateName, w.districtName, null) : true
    );

    const scopedLiveObs: LiveHazardObservationRecord[] = (sbLiveObsRes.records || []).filter((o) => {
      if (!inDateRange(o.observedAt || o.fetchedAt)) return false;
      if (!stateName && !districtName) return true;
      return matchesScope(o.state || o.location, o.district || o.location, null);
    });

    const liveHydroObservations = scopedLiveObs.filter(
      (o) => o.sourceCode !== 'USGS_EARTHQUAKES'
    );

    // Build CWC water-level station trends from real consecutive observations
    const cwcByStation = new Map<string, typeof cwcRes.observations>();
    for (const obs of cwcRes.observations || []) {
      const key = `${obs.station}|${obs.district}`;
      const list = cwcByStation.get(key) || [];
      list.push(obs);
      cwcByStation.set(key, list);
    }
    const cwcStationTrends: SituationCwcStationTrend[] = Array.from(cwcByStation.values())
      .map((list) => {
        const sorted = [...list].sort(
          (a, b) => Date.parse(b.observedAt || '') - Date.parse(a.observedAt || '')
        );
        const latest = sorted[0];
        const prev = sorted.find(
          (item, idx) => idx > 0 && item.riverWaterLevelM != null && item.observedAt !== latest.observedAt
        );
        const latestWl = latest?.riverWaterLevelM ?? null;
        const prevWl = prev?.riverWaterLevelM ?? null;
        const delta =
          latestWl != null && prevWl != null ? Math.round((latestWl - prevWl) * 1000) / 1000 : null;
        let trend: SituationCwcStationTrend['trend'] = 'insufficient_data';
        if (delta != null) {
          trend = delta > 0.02 ? 'rising' : delta < -0.02 ? 'falling' : 'steady';
        }
        return {
          station: latest.station,
          river: latest.river,
          basin: latest.basin,
          district: latest.district,
          state: latest.state,
          lat: latest.latitude,
          lng: latest.longitude,
          latestObservedAt: latest.observedAt,
          latestWaterLevelM: latestWl,
          previousWaterLevelM: prevWl,
          waterLevelDeltaM: delta,
          trend,
          latestRainfallMm: latest.rainfallMm,
          observationCount: sorted.length,
        };
      })
      .slice(0, 12);

    const affectedDistrictsSet = new Set<string>();
    if (districtName) affectedDistrictsSet.add(districtName);
    floodWarnings.forEach((a) => {
      if (a.areaDescription) affectedDistrictsSet.add(a.areaDescription.split(',')[0].trim());
    });
    scopedImdWarnings.forEach((w) => {
      if (w.districtName) affectedDistrictsSet.add(w.districtName);
    });
    const historicalDfsi = distContext?.floodSeverityIndex?.dfsi ?? null;
    const climateRiskLabel = distContext?.climateRisk?.riskLabel ?? null;

    // Determine Flood Risk Indicator strictly from Official Warning -> Official Forecast -> Baseline Index
    let floodRiskStatus: SituationReportPayload['hazardOutlook']['flood']['riskStatus'] = {
      label: 'Insufficient Live Warning Data',
      basis: 'Insufficient Data',
      explanation: 'No active official flood warning or heavy rainfall forecast is currently recorded for this location.',
    };
    const maxRainForecastMm = Math.max(
      0,
      ...(wxForecast?.daily || []).map((d) => d.precipitationSumMm ?? 0),
      ...(sbWeather.rows || []).map((r) => r.precipitationSumMm ?? 0)
    );
    if (floodWarnings.length > 0 || scopedImdWarnings.some((w) => w.warningColor === 'red' || w.warningColor === 'orange')) {
      const topWarn = floodWarnings[0];
      floodRiskStatus = {
        label: topWarn ? `${topWarn.severity} Official Advisory` : 'Official Weather Warning Active',
        basis: 'Official Warning',
        explanation: topWarn
          ? `${topWarn.alertSource}: ${topWarn.disasterType} (${topWarn.areaDescription})`
          : `IMD District Warning active for ${scopedImdWarnings[0]?.districtName}.`,
      };
    } else if (maxRainForecastMm >= 20) {
      floodRiskStatus = {
        label: maxRainForecastMm >= 64 ? 'Heavy Rainfall Forecast' : 'Moderate Rainfall Forecast',
        basis: 'Official Forecast',
        explanation: `Open-Meteo forecast indicates up to ${maxRainForecastMm.toFixed(1)} mm 24h precipitation across the upcoming outlook window.`,
      };
    } else if (historicalDfsi != null) {
      floodRiskStatus = {
        label: `Baseline DFSI ${historicalDfsi.toFixed(2)}`,
        basis: 'Calculated Baseline Index',
        explanation: `Derived from historical District Flood Severity Index (${climateRiskLabel || 'Reference profile'}) — not an active live flood warning.`,
      };
    }

    const forecastDates = [
      ...(wxForecast?.daily || []).map((d) => d.date),
      ...(sbWeather.rows || []).map((r) => r.forecastDate),
    ]
      .filter(Boolean)
      .sort();
    const forecastValidityWindow =
      forecastDates.length >= 2
        ? `${forecastDates[0]} to ${forecastDates[forecastDates.length - 1]}`
        : forecastDates[0] || null;

    // Earthquakes: combine live USGS India events + synced live_hazard_observations USGS rows
    const eqMap = new Map<string, SituationEarthquakeItem>();
    for (const ev of sourcesPayload.externalHazards || []) {
      if (ev.hazardType.toLowerCase() !== 'earthquake') continue;
      if (!inDateRange(ev.observedAt)) continue;
      const distKm =
        scopeLat != null && scopeLng != null && ev.lat != null && ev.lng != null
          ? Math.round(haversineDistanceKm(scopeLat, scopeLng, ev.lat, ev.lng))
          : ev.distanceKmFromIncident;
      eqMap.set(ev.id, {
        id: ev.id,
        title: ev.title,
        epicentre: ev.location,
        magnitude: ev.magnitude ?? null,
        depthKm: ev.depthKm ?? null,
        lat: ev.lat,
        lng: ev.lng,
        distanceKm: distKm,
        observedAt: ev.observedAt,
        severity: ev.severity,
        sourceLabel: ev.sourceLabel,
        sourceUrl: ev.sourceUrl,
        classification: 'Live Official Observation',
      });
    }
    for (const obs of sbLiveObsRes.records || []) {
      if (obs.sourceCode !== 'USGS_EARTHQUAKES') continue;
      if (!inDateRange(obs.observedAt || obs.fetchedAt)) continue;
      const extKey = `usgs-${obs.externalId}`;
      if (eqMap.has(extKey)) continue;
      const magMatch = obs.title.match(/M\s*([0-9]+(?:\.[0-9]+)?)/i);
      const distKm =
        scopeLat != null && scopeLng != null && obs.latitude != null && obs.longitude != null
          ? Math.round(haversineDistanceKm(scopeLat, scopeLng, obs.latitude, obs.longitude))
          : null;
      eqMap.set(extKey, {
        id: extKey,
        title: obs.title,
        epicentre: obs.location || obs.district || obs.state || 'India Region',
        magnitude: magMatch ? Number(magMatch[1]) : null,
        depthKm: null,
        lat: obs.latitude,
        lng: obs.longitude,
        distanceKm: distKm,
        observedAt: obs.observedAt || obs.fetchedAt || '',
        severity: obs.severity || 'Recorded',
        sourceLabel: 'Synced USGS Observation Feed',
        sourceUrl: obs.sourceUrl,
        classification: 'Synced Hazard Feed',
      });
    }
    const recentEarthquakes = Array.from(eqMap.values())
      .sort((a, b) => Date.parse(b.observedAt || '') - Date.parse(a.observedAt || ''))
      .slice(0, 15);

    const activeHazardTotal = floodWarnings.length + scopedImdWarnings.length + seismicAlerts.length + recentEarthquakes.length;

    // 5. Fact-grounded Executive Situation Summary & Recommended Actions
    const scopeLabel = districtName
      ? `${districtName}${stateName ? `, ${stateName}` : ''}`
      : stateName || 'India Operational Scope';

    const pendingRescueCount = rescueKpis.submitted + rescueKpis.assigned;
    const activeEnRouteCount = rescueKpis.enRoute + rescueKpis.arrived;
    const awaitingFamilyCount = familyKpis.received + familyKpis.awaiting;

    const currentSituation = `${scopeLabel}: ${roadCounts.confirmed} confirmed/partial road disruption(s), ${rescueKpis.total} rescue request(s) in scope, ${familyKpis.total} FamilyLink/welfare record(s), and ${activeHazardTotal} official hazard or seismic observation(s) recorded for the selected reporting window.`;
    const confirmedRoadDisruptionsText =
      roadCounts.total === 0
        ? 'No active road disruptions recorded for this scope and date window.'
        : `${roadCounts.confirmed} confirmed/partial disruption(s), ${roadCounts.reportedUnverified} awaiting field verification, and ${roadCounts.cleared} cleared/reopened corridor(s).`;
    const rescueProgressSummary =
      rescueKpis.total === 0
        ? 'No rescue dispatch requests recorded in the selected scope and period.'
        : `${rescueKpis.completed} completed, ${rescueKpis.arrived} unit(s) arrived on scene, ${rescueKpis.enRoute} en route, and ${rescueKpis.assigned} assigned awaiting dispatch.`;
    const pendingEmergencyRequests =
      pendingRescueCount > 0
        ? `${pendingRescueCount} request(s) currently awaiting unit assignment or en-route dispatch (${rescueKpis.submitted} newly submitted / verified).`
        : activeEnRouteCount > 0
          ? `0 unassigned requests pending; ${activeEnRouteCount} active request(s) currently en route or on scene.`
          : 'No pending unfulfilled rescue requests in the selected window.';
    const familyRequestsAwaiting =
      awaitingFamilyCount > 0
        ? `${awaitingFamilyCount} FamilyLink/welfare request(s) currently received or awaiting response (${familyKpis.matched} candidate match(es) under verification, ${familyKpis.resolved} resolved).`
        : familyKpis.total > 0
          ? `All ${familyKpis.total} recorded request(s) have progressed to match review, contact established, or resolution.`
          : 'No FamilyLink or welfare requests recorded in the selected scope and window.';
    const activeHazardWarnings =
      floodWarnings.length + scopedImdWarnings.length + seismicAlerts.length > 0
        ? `${floodWarnings.length} NDMA SACHET flood/weather advisory(ies), ${scopedImdWarnings.length} IMD district warning(s), and ${recentEarthquakes.length} recent recorded seismic event(s) in India region.`
        : `No active NDMA SACHET flood/seismic warnings matched ${scopeLabel}; ${recentEarthquakes.length} recent regional seismic observation(s) logged by USGS.`;

    const recommendedPriorities: string[] = [];
    if (roadCounts.reportedUnverified > 0) {
      recommendedPriorities.push(
        `Verify ${roadCounts.reportedUnverified} unverified citizen road blockage report(s) and confirm safe hospital detour corridors.`
      );
    }
    if (roadCounts.confirmed > 0) {
      recommendedPriorities.push(
        `Maintain alternate ambulance routing around ${roadCounts.confirmed} confirmed/partial road obstruction(s) in ${scopeLabel}.`
      );
    }
    if (rescueKpis.submitted > 0) {
      recommendedPriorities.push(
        `Prioritise unit assignment for ${rescueKpis.submitted} awaiting rescue request(s) by clinical urgency.`
      );
    }
    if (awaitingFamilyCount > 0 || familyKpis.matched > 0) {
      recommendedPriorities.push(
        `Review ${awaitingFamilyCount} awaiting FamilyLink inquiry(ies) and complete human identity confirmation for ${familyKpis.matched} candidate match(es).`
      );
    }
    if (floodWarnings.length > 0 || scopedImdWarnings.length > 0) {
      recommendedPriorities.push(
        `Monitor official NDMA SACHET / IMD advisories and river-level gauge trends before committing low-lying road transfers.`
      );
    }
    if (recommendedPriorities.length === 0) {
      recommendedPriorities.push(
        'Maintain routine monitoring of official NDMA SACHET, IMD weather feeds, and hospital readiness across the active district.'
      );
    }

    // Build hazard map markers (SACHET geo alerts, CWC river stations, live hazard observations with valid coords)
    const hazardMapMarkers: SituationReportPayload['roadImpact']['hazardMapMarkers'] = [];
    floodWarnings.forEach((fw) => {
      if (fw.lat != null && fw.lng != null && isValidIndiaCoordinate(fw.lat, fw.lng)) {
        hazardMapMarkers.push({
          id: `fw-${fw.identifier}`,
          label: `${fw.disasterType} (${fw.severity})`,
          kind: 'sachet_flood',
          severity: fw.severity,
          lat: fw.lat,
          lng: fw.lng,
          detail: `${fw.alertSource} · ${fw.areaDescription}`,
          observedAt: fw.effectiveStartTime || fw.retrievedAt,
        });
      }
    });
    cwcStationTrends.forEach((st) => {
      if (st.lat != null && st.lng != null && isValidIndiaCoordinate(st.lat, st.lng)) {
        hazardMapMarkers.push({
          id: `cwc-${st.station}`,
          label: `CWC Gauge: ${st.station}`,
          kind: 'cwc_station',
          severity: st.trend === 'rising' ? 'Rising' : 'Telemetry',
          lat: st.lat,
          lng: st.lng,
          detail: `${st.river || st.district} · Level: ${st.latestWaterLevelM != null ? `${st.latestWaterLevelM} m` : 'N/A'}`,
          observedAt: st.latestObservedAt,
        });
      }
    });
    liveHydroObservations.forEach((obs) => {
      if (obs.latitude != null && obs.longitude != null && isValidIndiaCoordinate(obs.latitude, obs.longitude)) {
        hazardMapMarkers.push({
          id: `obs-${obs.id}`,
          label: obs.title,
          kind: 'hazard_obs',
          severity: obs.severity || 'Observed',
          lat: obs.latitude,
          lng: obs.longitude,
          detail: obs.location || obs.district || obs.state || 'Observed hazard feed',
          observedAt: obs.observedAt,
        });
      }
    });

    const activeGpsUnits = isStaffView
      ? allUnits.filter(
          (u) =>
            Boolean(u.gpsSharingAuthorised) &&
            isValidIndiaCoordinate(u.lastLat ?? NaN, u.lastLng ?? NaN) &&
            matchesScope(u.stateName, u.baseDistrict, u.incidentId)
        )
      : [];

    const showFloodZoneOverlay = Boolean(
      distContext?.boundary?.geometryGeojson &&
        (floodWarnings.length > 0 ||
          scopedImdWarnings.some((w) => w.warningColor === 'red' || w.warningColor === 'orange') ||
          maxRainForecastMm >= 20 ||
          (activeInc?.disasterType || '').toLowerCase().includes('flood'))
    );

    const report: SituationReportPayload = {
      generatedAt: new Date().toISOString(),
      dateRange,
      scope: {
        incidentId: scopedIncidentId,
        locationLabel: scopeLabel,
        stateName,
        districtName,
        lat: scopeLat,
        lng: scopeLng,
        radiusKm: activeInc?.radiusKm ?? null,
        createdAt: activeInc?.createdAt ?? null,
        severity: activeInc?.severity ?? null,
        isTraining,
        disasterType: activeInc?.disasterType || null,
      },
      isStaffView,
      availableIncidents: listIncidents(isTraining).map((inc) => ({
        id: inc.id,
        label: `${inc.districtName}, ${inc.stateName} — ${inc.disasterType}`,
        stateName: inc.stateName,
        districtName: inc.districtName,
        disasterType: inc.disasterType,
        isTraining: Boolean(inc.isTraining),
      })),
      kpis: {
        roadDisruptions: roadCounts,
        rescueProgress: rescueKpis,
        familyLink: familyKpis,
        activeOfficialHazards: {
          total: activeHazardTotal,
          sachetMatched: floodWarnings.length + seismicAlerts.length,
          imdWarnings: scopedImdWarnings.length,
          recentEarthquakes: recentEarthquakes.length,
        },
      },
      roadImpact: {
        disruptions: rawDisruptions,
        nearbyHospitals,
        supabaseRoadReportsPermissionDenied: sbRoadProbe.permissionDenied,
        districtBoundaryGeojson: distContext?.boundary?.geometryGeojson ?? null,
        showFloodZoneOverlay,
        hazardMapMarkers: hazardMapMarkers.slice(0, 18),
      },
      rescueOperations: {
        restrictedForCitizen: !isStaffView,
        requests: isStaffView ? mappedRescueItems : [],
        activeGpsUnits,
      },
      hazardOutlook: {
        flood: {
          officialWarnings: floodWarnings.slice(0, 10),
          imdWarnings: scopedImdWarnings.slice(0, 10),
          archivedOfficialAdvisories: (archivedAlertsRes.records || []).slice(0, 8),
          liveHydroObservations: liveHydroObservations.slice(0, 10),
          weatherForecast: wxForecast,
          supabaseWeatherRows: (sbWeather.rows || []).slice(0, 14),
          cwcStationTrends,
          affectedDistricts: Array.from(affectedDistrictsSet).slice(0, 12),
          historicalDfsi,
          climateRiskLabel,
          riskStatus: floodRiskStatus,
          forecastValidityWindow,
        },
        earthquake: {
          recentEvents: recentEarthquakes,
          officialSeismicAlerts: seismicAlerts.slice(0, 6),
          historicalSeismicNote:
            'Historical seismic zone and past earthquake records provide preparedness context only and do not indicate elevated short-term probability.',
          predictionDisclaimer:
            'SURAKSHA never predicts the exact time, location, or probability of future earthquakes. All seismic listings show only officially recorded events.',
        },
      },
      familyWelfare: {
        restrictedForCitizen: !isStaffView,
        cases: isStaffView ? mappedFamily : [],
      },
      brief: {
        currentSituation,
        confirmedRoadDisruptions: confirmedRoadDisruptionsText,
        rescueProgressSummary,
        pendingEmergencyRequests,
        familyRequestsAwaiting,
        activeHazardWarnings,
        recommendedPriorities,
      },
    };

    res.json({ report });
  });

  // ---------- Notifications & Training & Admin Backup ----------

  app.get('/api/notifications/status', requireRoles(['hospital_incharge', 'coordinator', 'admin']), (_req, res) => {
    res.json(getNotificationChannelStatus());
  });

  app.post('/api/notifications/test', requireRoles(['admin', 'coordinator']), async (req, res) => {
    if (isDemoSessionActor(req)) {
      return res.status(403).json({ error: 'Demo Coordinator session cannot dispatch external SMS/WhatsApp tests.' });
    }
    const { channel, recipientPhone, messageText } = req.body || {};
    if (!recipientPhone || !messageText) {
      return res.status(400).json({ error: 'Recipient phone and message text are required.' });
    }
    const result = await dispatchChannelNotification({
      channel: channel === 'whatsapp' ? 'whatsapp' : 'sms',
      recipientPhone: String(recipientPhone),
      templateType: 'eoc_manual_dispatch',
      messageText: String(messageText),
    });
    res.json(result);
  });

  app.get('/api/training/scenarios', (_req, res) => {
    res.json({ scenarios: INDIA_TRAINING_SCENARIOS });
  });

  app.post('/api/training/load-scenario', (req, res) => {
    const { scenarioId } = req.body || {};
    const incident = loadIsolatedTrainingScenario(String(scenarioId || INDIA_TRAINING_SCENARIOS[0].id), req.actor.name);
    res.status(201).json({ incident });
  });

  app.post('/api/training/start-demo', (req, res) => {
    const requestedRole = (req.body?.role ?? 'coordinator') as
      | 'citizen'
      | 'coordinator'
      | 'hospital_staff'
      | 'rescue_admin';
    if (
      requestedRole !== 'citizen' &&
      requestedRole !== 'coordinator' &&
      requestedRole !== 'hospital_staff' &&
      requestedRole !== 'rescue_admin'
    ) {
      return res.status(400).json({ error: 'Valid demo role is required (citizen, rescue_admin, hospital_staff, coordinator).' });
    }
    const existingChamoli = listIncidents(true).find(
      (i) => i.isTraining && i.trainingScenarioId === 'sim-flood-chamoli'
    );
    const incident =
      existingChamoli || loadIsolatedTrainingScenario('sim-flood-chamoli', 'Chamoli Demo Session');

    if (requestedRole === 'citizen') {
      logAuditEvent(
        'citizen',
        'Chamoli Demo Citizen',
        'training_demo',
        incident.id,
        'Started Chamoli Guided Demo as Citizen (no staff token issued)',
        { scenarioId: 'sim-flood-chamoli' },
        null
      );
      return res.status(201).json({
        incident,
        user: null,
        token: null,
        activeRole: 'citizen',
        expiresAt: null,
        isDemoSession: true,
      });
    }

    const session = createDemoRoleSession(requestedRole, incident.id);
    logAuditEvent(
      requestedRole,
      session.user.fullName,
      'training_demo',
      incident.id,
      `Started Chamoli Guided Demo as ${requestedRole}`,
      { scenarioId: 'sim-flood-chamoli' },
      session.user.id
    );
    return res.status(201).json({
      incident,
      user: session.user,
      token: session.token,
      activeRole: requestedRole,
      expiresAt: session.expiresAt,
      isDemoSession: true,
    });
  });

  app.post('/api/training/switch-role', (_req, res) => {
    return res.status(403).json({
      error: 'Demo sessions are strictly locked to the selected role. Exit demo to choose another role.',
    });
  });

  app.post('/api/training/exit-demo', (req, res) => {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ') && isDemoSessionActor(req)) {
      revokeStaffSession(auth.slice(7).trim());
    }
    revokeAllDemoSessions();
    res.json({ ok: true });
  });

  app.get('/api/training/careclock-preview', requireRoles(['hospital_staff', 'hospital_incharge', 'coordinator', 'admin']), (req, res) => {
    const incidentId = typeof req.query.incidentId === 'string' ? req.query.incidentId : null;
    const incident = incidentId ? getIncidentById(incidentId) : null;
    if (!incident || !incident.isTraining) {
      return res.status(403).json({ error: 'Synthetic preview is strictly limited to isolated Training Drill incidents.' });
    }
    const records = listCareClockRecords(incident.id);
    const deps = listFacilityDependencies(incident.id);
    const facs = listOperationalFacilities(incident.id);
    const roads = listRoadDisruptions(incident.id);
    const alerts = computeCareClockAlerts(records, deps, facs, roads, incident.severity);
    res.json({ records, alerts });
  });

  app.post('/api/training/careclock-recommend', requireRoles(['hospital_staff', 'hospital_incharge', 'coordinator', 'admin']), (req, res) => {
    const { careClockId, incidentId } = req.body as { careClockId?: string; incidentId?: string | null };
    const incident = incidentId ? getIncidentById(incidentId) : null;
    if (!incident || !incident.isTraining || !careClockId) {
      return res.status(403).json({ error: 'Synthetic recommendation preview is strictly limited to isolated Training Drills.' });
    }
    const record = listCareClockRecords(incident.id).find((r) => r.id === careClockId);
    if (!record) return res.status(404).json({ error: 'Training CareClock record not found.' });
    const recommendation = computeCareClockUnitRecommendation({
      record,
      facilities: listOperationalFacilities(incident.id),
      dependencies: listFacilityDependencies(incident.id),
      units: listRescueUnits(incident.id),
      roadDisruptions: listRoadDisruptions(incident.id),
    });
    res.json({ recommendation });
  });

  app.post('/api/training/reset', (_req, res) => {
    revokeAllDemoSessions();
    clearTrainingData();
    res.json({ ok: true });
  });

  app.get('/api/admin/backup', requireRoles(['admin']), (_req, res) => {
    const backupFile = createDatabaseBackupFile();
    res.download(backupFile, `suraksha-sqlite-backup-${new Date().toISOString().slice(0, 10)}.db`, () => {
      try {
        fs.unlinkSync(backupFile);
      } catch {
        // ignore cleanup error
      }
    });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[SURAKSHA Server Error]', err);
    res.status(500).json({ error: 'Internal server error occurred.' });
  });

  // Vite dev middleware vs production dist
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, ws: { server: httpServer } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SURAKSHA server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SURAKSHA server:', err);
  process.exit(1);
});
