import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'suraksha-test-'));
const tempDbPath = path.join(tempDir, 'suraksha-test.db');
process.env.SURAKSHA_DB_PATH = tempDbPath;

const {
  authenticateStaffUser,
  clearTrainingData,
  createDemoRoleSession,
  createFamilyCase,
  createIncident,
  createInitialAdmin,
  createRescueRequest,
  getDb,
  hashPassword,
  insertNotificationLog,
  isCareClockRecordForUser,
  isDemoUser,
  isHospitalRecordForUser,
  isLocationInRescueAdminRegion,
  listCareClockRecords,
  listIncidents,
  listNotificationLogs,
  listOperationalFacilities,
  listRescueRequestsForStaff,
  revokeStaffSession,
  trackFamilyCaseByCitizenCode,
  transitionFamilyCase,
  updateRescueRequestTransition,
  upsertOperationalFacility,
  verifyPassword,
  verifyStaffSessionToken,
} = await import('../server/db');
const { validateAndPreviewFacilityRows } = await import('../server/facilityImportValidation');
const { computeCareClockAlerts } = await import('../server/indiaAdapters');
const { classifySupabaseError } = await import('../server/supabaseReference');
const { loadIsolatedTrainingScenario } = await import('../server/trainingScenarios');
const {
  DEFAULT_SUPABASE_URL,
  normalizeSupabaseKey,
  normalizeSupabaseUrl,
} = await import('../src/config/supabaseConfig');
const { detectNetworkHealth } = await import('../src/services/offlineQueue');
const {
  getFacilityCapacityFreshness,
  hasReportedCapacityValues,
  isCapacityStale6h,
  SIX_HOURS_MS,
} = await import('../src/utils/capacityReadiness');
const { evaluatePathAccess } = await import('../src/utils/roleAccess');

describe('SURAKSHA Reliability & Core Operational Tests', () => {
  before(() => {
    getDb();
  });

  after(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('1. Normalizes Supabase URLs from bare project ID or /rest/v1 paths and classifies errors honestly', () => {
    assert.equal(normalizeSupabaseUrl('eqhwsebuvohemnzmqlrv'), DEFAULT_SUPABASE_URL);
    assert.equal(normalizeSupabaseUrl('"https://eqhwsebuvohemnzmqlrv.supabase.co/rest/v1/"'), DEFAULT_SUPABASE_URL);
    assert.equal(normalizeSupabaseUrl(''), DEFAULT_SUPABASE_URL);
    assert.equal(normalizeSupabaseKey(' "anon-test-key" '), 'anon-test-key');

    const rlsErr = classifySupabaseError(Object.assign(new Error('permission denied for table hospital_directory'), { status: 403 }));
    assert.equal(rlsErr.category, 'permission_denied');

    const timeoutErr = classifySupabaseError(Object.assign(new Error('Request timed out'), { status: 504 }));
    assert.equal(timeoutErr.category, 'timeout');

    const missingErr = classifySupabaseError(new Error('VITE_SUPABASE_PUBLISHABLE_KEY is not configured'));
    assert.equal(missingErr.category, 'missing_config');
  });

  it('2. Enforces role isolation, regional boundaries, and demo-only session constraints', () => {
    const demoInc = loadIsolatedTrainingScenario('sim-flood-chamoli', 'Demo Setup');
    const rescueSession = createDemoRoleSession('rescue_admin', demoInc.id);
    assert.equal(isDemoUser(rescueSession.user), true);
    assert.equal(isLocationInRescueAdminRegion('Uttarakhand', 'Chamoli', rescueSession.user), true);
    assert.equal(isLocationInRescueAdminRegion('Kerala', 'Wayanad', rescueSession.user), false);

    const staffSession = createDemoRoleSession('hospital_staff', demoInc.id);
    assert.equal(staffSession.user.role, 'hospital_staff');
    assert.equal(isDemoUser(staffSession.user), true);
    assert.equal(
      isHospitalRecordForUser(
        { facilityId: staffSession.user.hospitalFacilityId, facilityName: staffSession.user.organization, district: 'Chamoli', stateName: 'Uttarakhand' },
        staffSession.user
      ),
      true
    );
    assert.equal(
      isHospitalRecordForUser(
        { facilityName: 'AIIMS Patna', district: 'Patna', stateName: 'Bihar' },
        staffSession.user
      ),
      false
    );
    assert.equal(
      isCareClockRecordForUser(
        { facilityId: staffSession.user.hospitalFacilityId ?? '', facilityName: staffSession.user.organization, district: 'Chamoli', stateName: 'Uttarakhand' },
        staffSession.user
      ),
      true
    );
    clearTrainingData();
  });

  it('3. Isolates Chamoli TRN-* demo scenario from live incidents and resets idempotently', () => {
    const liveInc = createIncident(
      {
        disasterType: 'Flood',
        locationName: 'Patna, Bihar',
        stateName: 'Bihar',
        districtName: 'Patna',
        lat: 25.5941,
        lng: 85.1376,
        radiusKm: 25,
      },
      'Live Operator'
    );

    const demoInc1 = loadIsolatedTrainingScenario('sim-flood-chamoli', 'Demo Presenter');
    assert.ok(demoInc1.id.startsWith('TRN-'));

    const liveOnly = listIncidents(false);
    assert.equal(liveOnly.some((inc) => inc.id === liveInc.id), true);
    assert.equal(liveOnly.some((inc) => inc.id.startsWith('TRN-')), false);

    const demoInc2 = loadIsolatedTrainingScenario('sim-flood-chamoli', 'Demo Presenter');
    const allWithTraining = listIncidents(true);
    const trnCount = allWithTraining.filter((inc) => inc.id.startsWith('TRN-')).length;
    assert.equal(trnCount, 1);
    assert.notEqual(demoInc1.id, demoInc2.id);

    const trnFacilities = listOperationalFacilities(demoInc2.id, true);
    assert.ok(trnFacilities.length >= 2);
    assert.ok(listCareClockRecords(demoInc2.id).length >= 1);

    clearTrainingData();
    assert.equal(listIncidents(true).some((inc) => inc.id.startsWith('TRN-')), false);
  });

  it('4. Persists nullable ventilatorsAvailable and enforces the 6-hour Stale Capacity Rule', () => {
    const unreported = upsertOperationalFacility({
      name: 'PHC Joshimath',
      facilityType: 'Primary Health Centre',
      stateName: 'Uttarakhand',
      districtName: 'Chamoli',
      address: 'Joshimath Market Road',
      phone: '01389-222111',
      lat: 30.5506,
      lng: 79.566,
      emergencyCapable: true,
      icuBedsTotal: null,
      icuBedsAvailable: null,
      ventilatorsAvailable: null,
      dialysisStations: null,
      oxygenAvailableHours: null,
      backupPowerHours: null,
      operationalStatus: 'unknown',
      verificationStatus: 'Unverified',
      sourceNote: 'Directory entry awaiting live staff report',
    });
    assert.equal(unreported.ventilatorsAvailable, null);
    assert.equal(hasReportedCapacityValues(unreported), false);
    assert.equal(getFacilityCapacityFreshness(unreported), 'not_reported');

    const freshFacility = upsertOperationalFacility({
      id: unreported.id,
      name: 'PHC Joshimath',
      facilityType: 'Primary Health Centre',
      stateName: 'Uttarakhand',
      districtName: 'Chamoli',
      address: 'Joshimath Market Road',
      phone: '01389-222111',
      lat: 30.5506,
      lng: 79.566,
      emergencyCapable: true,
      icuBedsTotal: 6,
      icuBedsAvailable: 2,
      ventilatorsAvailable: 1,
      dialysisStations: 2,
      oxygenAvailableHours: 14,
      backupPowerHours: 10,
      operationalStatus: 'constrained',
      verificationStatus: 'Verified',
      sourceNote: 'Reported by Hospital Staff in unit test',
      verifiedByName: 'Staff Test',
    });
    assert.equal(freshFacility.ventilatorsAvailable, 1);
    assert.equal(getFacilityCapacityFreshness(freshFacility), 'fresh');

    const nowMs = Date.parse(freshFacility.updatedAt);
    assert.equal(isCapacityStale6h(freshFacility.updatedAt, nowMs + SIX_HOURS_MS - 10_000), false);
    assert.equal(isCapacityStale6h(freshFacility.updatedAt, nowMs + SIX_HOURS_MS + 10_000), true);
    assert.equal(getFacilityCapacityFreshness(freshFacility, nowMs + SIX_HOURS_MS + 10_000), 'stale');

    insertNotificationLog({
      channel: 'sms',
      recipientMasked: 'PHC Joshimath (****2111)',
      templateType: 'capacity_refresh_request',
      status: 'not_connected',
      messagePreview: `Capacity update requested by Rescue Admin for ${freshFacility.id}`,
    });
    assert.ok(listNotificationLogs(10).some((n) => n.templateType === 'capacity_refresh_request'));
  });

  it('5. Validates facility import spreadsheets across ready, needs_correction, duplicate, and failed rows', () => {
    const existing = listOperationalFacilities(null, false);
    assert.ok(existing.length >= 1);
    const existingRow = existing[0];
    const preview = validateAndPreviewFacilityRows(
      [
        {
          name: 'CHC Karnaprayag',
          state: 'Uttarakhand',
          district: 'Chamoli',
          lat: '30.2591',
          lng: '79.2189',
          icu_beds_available: '4',
          phone: '01363244100',
        },
        {
          name: 'Clinic Incomplete Phone',
          state: 'Uttarakhand',
          district: 'Chamoli',
          lat: '30.402',
          lng: '79.321',
          phone: '108',
        },
        {
          name: existingRow.name,
          state: existingRow.stateName,
          district: existingRow.districtName,
          lat: String(existingRow.lat),
          lng: String(existingRow.lng),
        },
        {
          name: 'Out of Bounds Clinic',
          state: 'Uttarakhand',
          district: 'Chamoli',
          lat: '52.100',
          lng: '13.400',
        },
      ],
      'chamoli-hospitals.csv',
      existing
    );

    assert.equal(preview.totalRows, 4);
    assert.equal(preview.readyCount, 1);
    assert.equal(preview.needsCorrectionCount, 1);
    assert.equal(preview.duplicateCount, 1);
    assert.equal(preview.failedCount, 1);
    assert.equal(preview.rows[0].validationStatus, 'ready');
    assert.equal(preview.rows[1].validationStatus, 'needs_correction');
    assert.equal(preview.rows[2].validationStatus, 'duplicate');
    assert.equal(preview.rows[3].validationStatus, 'failed');
  });

  it('6. Masks FamilyLink shelter PII until staff completes the human verification gate', () => {
    const created = createFamilyCase(
      {
        caseType: 'i_am_safe',
        maskedSubjectRef: 'Ramesh S. (M, 58)',
        ageBand: 'Adult (18-59)',
        nonSensitiveDescriptors: 'Blue raincoat, dialysis card',
        stateName: 'Uttarakhand',
        district: 'Chamoli',
        lastKnownLocation: 'Gopeshwar Bus Stand',
        lastKnownTime: new Date().toISOString(),
        shelterOrFacilityName: 'Gopeshwar Municipal Relief Shelter',
        consentForNotification: true,
      },
      'citizen',
      'Citizen Caller'
    );

    const beforeVerify = trackFamilyCaseByCitizenCode(
      created.familyCase.trackingCode,
      created.claimCode
    );
    assert.ok(beforeVerify);
    assert.equal(beforeVerify.shelterOrFacilityName, null);

    transitionFamilyCase(
      created.familyCase.id,
      { status: 'verified_match', candidateMatchNote: 'Verified by relief desk phone call' },
      'rescue_admin',
      'Control Room Desk'
    );

    const afterVerify = trackFamilyCaseByCitizenCode(
      created.familyCase.trackingCode,
      created.claimCode
    );
    assert.ok(afterVerify);
    assert.equal(afterVerify.shelterOrFacilityName, 'Gopeshwar Municipal Relief Shelter');
  });

  it('7. Deduplicates offline rescue retries and supports full rescue lifecycle + Pending sync detection', () => {
    assert.equal(detectNetworkHealth(2, 0), 'Sync Pending');

    const first = createRescueRequest(
      {
        clientTempId: 'OFF-TEST-RETRY-01',
        citizenAlias: 'Sita Devi',
        contactPhone: '9876543210',
        category: 'Medical emergency',
        urgency: 'critical',
        stateName: 'Uttarakhand',
        district: 'Chamoli',
        zoneName: 'Pipalkoti Ward 3',
        lat: 30.432,
        lng: 79.429,
        locationSource: 'manual_map_pin',
        peopleCount: 2,
        clinicalNote: 'Dialysis interruption risk',
      },
      'citizen',
      'Sita Devi'
    );
    assert.equal(first.deduplicated, false);

    const retry = createRescueRequest(
      {
        clientTempId: 'OFF-TEST-RETRY-01',
        citizenAlias: 'Sita Devi',
        contactPhone: '9876543210',
        category: 'Medical emergency',
        urgency: 'critical',
        stateName: 'Uttarakhand',
        district: 'Chamoli',
        zoneName: 'Pipalkoti Ward 3',
        lat: 30.432,
        lng: 79.429,
        locationSource: 'manual_map_pin',
        peopleCount: 2,
        clinicalNote: 'Dialysis interruption risk',
      },
      'citizen',
      'Sita Devi'
    );
    assert.equal(retry.deduplicated, true);
    assert.equal(retry.request.id, first.request.id);

    const verified = updateRescueRequestTransition(
      first.request.id,
      { status: 'verified' },
      'rescue_admin',
      'Command Officer'
    );
    assert.equal(verified?.status, 'verified');

    const completed = updateRescueRequestTransition(
      first.request.id,
      { status: 'completed' },
      'rescue_admin',
      'Command Officer'
    );
    assert.equal(completed?.status, 'completed');
    assert.ok(listRescueRequestsForStaff().some((r) => r.id === first.request.id));
  });

  it('8. Hashes passwords with salted scrypt, verifies tokens, and rejects invalid credentials or revoked sessions', () => {
    const pw = 'Suraksha@Test2026!';
    const hashA = hashPassword(pw);
    const hashB = hashPassword(pw);
    assert.notEqual(hashA, hashB);
    assert.equal(verifyPassword(pw, hashA), true);
    assert.equal(verifyPassword('wrong-password', hashA), false);

    const admin = createInitialAdmin({
      fullName: 'District Governance Admin',
      emailOrPhone: 'admin.test@suraksha.in',
      password: pw,
      organization: 'Uttarakhand SDMA',
      stateName: 'Uttarakhand',
      districtName: 'Chamoli',
    });
    assert.equal(admin.role, 'admin');

    assert.equal(authenticateStaffUser('admin.test@suraksha.in', 'bad-pass'), null);
    const auth = authenticateStaffUser('admin.test@suraksha.in', pw);
    assert.ok(auth);
    assert.equal(auth.user.id, admin.id);

    const verified = verifyStaffSessionToken(auth.token);
    assert.ok(verified);
    assert.equal(verified.user.emailOrPhone, 'admin.test@suraksha.in');

    revokeStaffSession(auth.token);
    assert.equal(verifyStaffSessionToken(auth.token), null);
  });

  it('9. Enforces role-based path access boundaries for citizen, hospital_staff, and rescue_admin', () => {
    assert.notEqual(evaluatePathAccess('/rescue-admin', 'citizen'), null);
    assert.notEqual(evaluatePathAccess('/careclock', 'citizen'), null);
    assert.equal(evaluatePathAccess('/caregraph', 'citizen'), null);
    assert.equal(evaluatePathAccess('/rescuetrack', 'citizen'), null);

    assert.equal(evaluatePathAccess('/hospital-staff', 'hospital_staff'), null);
    assert.equal(evaluatePathAccess('/careclock', 'hospital_staff'), null);
    assert.notEqual(evaluatePathAccess('/rescue-admin', 'hospital_staff'), null);
    assert.notEqual(evaluatePathAccess('/caregraph', 'hospital_staff'), null);

    assert.equal(evaluatePathAccess('/rescue-admin', 'rescue_admin'), null);
    assert.notEqual(evaluatePathAccess('/careclock', 'rescue_admin'), null);
    assert.notEqual(evaluatePathAccess('/rescuetrack', 'rescue_admin'), null);
    assert.equal(evaluatePathAccess('/rescue-admin', 'coordinator'), null);
  });

  it('10. Computes explainable CareClock RED/ORANGE/YELLOW priority alerts and ignores completed patients', () => {
    const now = Date.now();
    const baseFacility = {
      id: 'FAC-CC-1',
      incidentId: null,
      name: 'District Hospital Puri',
      facilityType: 'District Hospital',
      stateName: 'Odisha',
      districtName: 'Puri',
      address: 'Puri Main Rd',
      phone: '06752222000',
      lat: 19.8135,
      lng: 85.8312,
      emergencyCapable: true,
      icuBedsTotal: 12,
      icuBedsAvailable: 3,
      ventilatorsAvailable: 2,
      dialysisStations: 4,
      dialysisStatus: 'limited' as const,
      oxygenAvailableHours: 4,
      oxygenStatus: 'limited' as const,
      backupPowerHours: 5,
      operationalStatus: 'constrained' as const,
      verificationStatus: 'Verified' as const,
      verificationAuthority: 'Hospital Staff',
      sourceNote: 'Test record',
      verifiedByName: 'Test Staff',
      verifiedAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
    };

    const records = [
      {
        id: 'CC-RED',
        incidentId: null,
        maskedPatientRef: 'PT-RED-1',
        facilityId: 'FAC-CC-1',
        facilityName: 'District Hospital Puri',
        stateName: 'Odisha',
        district: 'Puri',
        careCategory: 'Dialysis' as const,
        priority: 'critical' as const,
        dueAt: new Date(now + 75 * 60_000).toISOString(), // 1.25h -> RED
        status: 'due_now' as const,
        supplyDependency: 'RO Power Substation',
        clinicianNotes: 'Dialysis due under 2h',
        assignedClinician: 'Dr. Das',
        createdByName: 'Test Staff',
        createdAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString(),
        auditHistory: [],
      },
      {
        id: 'CC-ORANGE',
        incidentId: null,
        maskedPatientRef: 'PT-ORG-2',
        facilityId: 'FAC-CC-1',
        facilityName: 'District Hospital Puri',
        stateName: 'Odisha',
        district: 'Puri',
        careCategory: 'Oxygen dependency' as const,
        priority: 'urgent' as const,
        dueAt: new Date(now + 4.5 * 3_600_000).toISOString(), // 4.5h -> ORANGE
        status: 'due_soon' as const,
        supplyDependency: 'Oxygen Manifold',
        clinicianNotes: 'O2 manifold refill needed',
        assignedClinician: 'Dr. Mohanty',
        createdByName: 'Test Staff',
        createdAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString(),
        auditHistory: [],
      },
      {
        id: 'CC-YELLOW',
        incidentId: null,
        maskedPatientRef: 'PT-YEL-3',
        facilityId: 'FAC-CC-2',
        facilityName: 'CHC Konark Operational',
        stateName: 'Odisha',
        district: 'Puri',
        careCategory: 'Insulin / Cold-chain' as const,
        priority: 'standard' as const,
        dueAt: new Date(now + 14 * 3_600_000).toISOString(), // 14h -> YELLOW
        status: 'scheduled' as const,
        supplyDependency: '2-8C Cold-Chain Battery',
        clinicianNotes: 'Scheduled cold-chain check',
        assignedClinician: 'Dr. Sen',
        createdByName: 'Test Staff',
        createdAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString(),
        auditHistory: [],
      },
      {
        id: 'CC-DONE',
        incidentId: null,
        maskedPatientRef: 'PT-DONE-4',
        facilityId: 'FAC-CC-1',
        facilityName: 'District Hospital Puri',
        stateName: 'Odisha',
        district: 'Puri',
        careCategory: 'Dialysis' as const,
        priority: 'critical' as const,
        dueAt: new Date(now + 30 * 60_000).toISOString(),
        status: 'completed' as const,
        supplyDependency: 'RO Power Substation',
        clinicianNotes: 'Already completed',
        assignedClinician: 'Dr. Sen',
        createdByName: 'Test Staff',
        createdAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString(),
        auditHistory: [],
      },
    ];

    const deps = [
      {
        id: 'DEP-1',
        incidentId: null,
        facilityId: 'FAC-CC-1',
        facilityName: 'District Hospital Puri',
        stateName: 'Odisha',
        district: 'Puri',
        dependencyType: 'power' as const,
        supplierOrAssetName: '33kV Coastal Feeder',
        reserveHours: 3.5,
        corridorName: 'Puri Substation Feeder Line',
        status: 'disrupted' as const,
        evidenceStatus: 'Verified' as const,
        notes: 'Feeder outage simulated for CareClock dependency test',
        submittedByRole: 'hospital_staff' as const,
        submittedByName: 'Test Staff',
        verifiedByName: null,
        createdAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString(),
      },
    ];

    const alerts = computeCareClockAlerts(records, deps, [baseFacility], [], 'High');
    assert.equal(alerts.length, 3);
    assert.equal(alerts[0].recordId, 'CC-RED');
    assert.equal(alerts[0].urgencyBand, 'RED');
    assert.equal(alerts[1].recordId, 'CC-ORANGE');
    assert.equal(alerts[1].urgencyBand, 'ORANGE');
    assert.equal(alerts[2].recordId, 'CC-YELLOW');
    assert.equal(alerts[2].urgencyBand, 'YELLOW');
    assert.equal(alerts.some((a) => a.recordId === 'CC-DONE'), false);
  });

  it('11. Isolates Puri & Kamrup simulation scenarios and rejects wrong FamilyLink claim codes', () => {
    const wrongClaim = createFamilyCase(
      {
        caseType: 'missing_person',
        maskedSubjectRef: 'Meera K. (F, 64)',
        ageBand: 'Older Adult (60+)',
        nonSensitiveDescriptors: 'Green saree, spectacles',
        stateName: 'Odisha',
        district: 'Puri',
        lastKnownLocation: 'Puri Railway Station',
        lastKnownTime: 'Today 10:00 IST',
        consentForNotification: true,
      },
      'citizen',
      'Citizen Caller'
    );
    assert.equal(trackFamilyCaseByCitizenCode(wrongClaim.familyCase.trackingCode, 'BAD999'), null);

    const puriDemo = loadIsolatedTrainingScenario('sim-cyclone-odisha', 'Puri Tester');
    assert.ok(puriDemo.id.startsWith('TRN-'));
    assert.equal(puriDemo.stateName, 'Odisha');
    assert.equal(puriDemo.districtName, 'Puri');
    assert.ok(listOperationalFacilities(puriDemo.id, true).every((f) => f.incidentId === puriDemo.id));

    const kamrupDemo = loadIsolatedTrainingScenario('sim-flood-assam', 'Assam Tester');
    assert.ok(kamrupDemo.id.startsWith('TRN-'));
    assert.equal(kamrupDemo.stateName, 'Assam');
    assert.equal(kamrupDemo.districtName, 'Kamrup');
    assert.equal(listIncidents(false).some((i) => i.id.startsWith('TRN-')), false);

    clearTrainingData();
    assert.equal(listIncidents(true).some((i) => i.id.startsWith('TRN-')), false);
  });
});
