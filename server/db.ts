import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type {
  AuditEntry,
  AuthorisedFacilityDependency,
  AvailabilityStatus,
  CareClockRecord,
  CreateCareClockRecordInput,
  CreateFacilityDependencyInput,
  CreateFamilyLinkCaseInput,
  CreateIncidentInput,
  CreateRescueRequestInput,
  CreateRescueUnitInput,
  CreateRoadDisruptionInput,
  FamilyLinkCase,
  FamilyLinkStatus,
  HospitalIncomingReferral,
  IncidentContext,
  OperationalFacility,
  OxygenUnitStatus,
  RequestStatus,
  RescueRequest,
  RescueResourceCategory,
  RescueUnit,
  RescueUnitStatus,
  RoadDisruption,
  RoadDisruptionSeverity,
  RoadDisruptionVerificationStatus,
  StaffUser,
  Top10ActionState,
  UserRole,
} from '../src/types/suraksha';

const DB_PATH = process.env.SURAKSHA_DB_PATH || path.resolve(process.cwd(), 'data', 'suraksha.db');

let dbInstance: DatabaseSync | null = null;

function ensureDir(filePath: string) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function generateId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function generateClaimCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return out;
}

function maskPhone(phone?: string | null): string {
  if (!phone) return '';
  const clean = phone.replace(/\s+/g, '');
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

function safeAddColumn(db: DatabaseSync, table: string, colDef: string) {
  const colName = colDef.trim().split(/\s+/)[0];
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === colName)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${colDef}`);
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  ensureDir(DB_PATH);
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      location_name TEXT NOT NULL,
      state_name TEXT NOT NULL,
      district_name TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      disaster_type TEXT NOT NULL,
      radius_km INTEGER NOT NULL,
      is_training INTEGER NOT NULL DEFAULT 0,
      training_scenario_id TEXT,
      created_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email_or_phone TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      organization TEXT NOT NULL,
      state_name TEXT NOT NULL,
      district_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      approved_by_name TEXT,
      approved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS staff_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES staff_users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS operational_facilities (
      id TEXT PRIMARY KEY,
      incident_id TEXT,
      name TEXT NOT NULL,
      facility_type TEXT NOT NULL,
      state_name TEXT NOT NULL,
      district_name TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      emergency_capable INTEGER,
      icu_beds_total INTEGER,
      icu_beds_available INTEGER,
      ventilators_available INTEGER,
      dialysis_stations INTEGER,
      oxygen_available_hours REAL,
      backup_power_hours REAL,
      operational_status TEXT NOT NULL DEFAULT 'unknown',
      verification_status TEXT NOT NULL DEFAULT 'Unverified',
      source_note TEXT NOT NULL DEFAULT '',
      verified_by_name TEXT,
      verified_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS facility_dependencies (
      id TEXT PRIMARY KEY,
      incident_id TEXT,
      facility_id TEXT NOT NULL,
      facility_name TEXT NOT NULL,
      state_name TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL,
      dependency_type TEXT NOT NULL,
      supplier_or_asset_name TEXT NOT NULL,
      reserve_hours REAL,
      corridor_name TEXT NOT NULL,
      status TEXT NOT NULL,
      evidence_status TEXT NOT NULL,
      notes TEXT NOT NULL,
      submitted_by_role TEXT NOT NULL,
      submitted_by_name TEXT NOT NULL,
      verified_by_name TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS careclock_records (
      id TEXT PRIMARY KEY,
      incident_id TEXT,
      masked_patient_ref TEXT NOT NULL,
      facility_id TEXT NOT NULL,
      facility_name TEXT NOT NULL,
      state_name TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL,
      care_category TEXT NOT NULL,
      priority TEXT NOT NULL,
      due_at TEXT NOT NULL,
      status TEXT NOT NULL,
      supply_dependency TEXT NOT NULL,
      clinician_notes TEXT NOT NULL,
      assigned_clinician TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      audit_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rescue_units (
      id TEXT PRIMARY KEY,
      incident_id TEXT,
      call_sign TEXT NOT NULL,
      unit_type TEXT NOT NULL,
      base_district TEXT NOT NULL,
      state_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      gps_sharing_authorised INTEGER NOT NULL DEFAULT 0,
      last_lat REAL,
      last_lng REAL,
      last_location_at TEXT,
      registered_by_name TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rescue_requests (
      id TEXT PRIMARY KEY,
      incident_id TEXT,
      client_temp_id TEXT,
      reference_code TEXT NOT NULL UNIQUE,
      claim_code_hash TEXT NOT NULL,
      citizen_alias TEXT NOT NULL,
      contact_phone_masked TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL,
      people_count INTEGER NOT NULL,
      state_name TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL,
      zone_name TEXT NOT NULL,
      lat REAL,
      lng REAL,
      location_source TEXT NOT NULL,
      urgency TEXT NOT NULL,
      status TEXT NOT NULL,
      rejection_reason TEXT,
      assigned_unit_id TEXT,
      target_facility_id TEXT,
      target_facility_name TEXT,
      clinical_summary_public TEXT NOT NULL,
      clinical_detail_staff TEXT NOT NULL,
      photo_data_url TEXT,
      possible_duplicate_of TEXT,
      spam_flags_json TEXT NOT NULL DEFAULT '[]',
      responder_last_lat REAL,
      responder_last_lng REAL,
      responder_location_at TEXT,
      created_at_client TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      audit_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS familylink_cases (
      id TEXT PRIMARY KEY,
      incident_id TEXT,
      client_temp_id TEXT,
      tracking_code TEXT NOT NULL UNIQUE,
      claim_code_hash TEXT NOT NULL,
      case_type TEXT NOT NULL,
      masked_subject_ref TEXT NOT NULL,
      age_band TEXT NOT NULL,
      non_sensitive_descriptors TEXT NOT NULL,
      state_name TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL,
      last_known_location TEXT NOT NULL,
      last_known_time TEXT NOT NULL,
      consent_lat REAL,
      consent_lng REAL,
      photo_data_url TEXT,
      shelter_or_facility_name TEXT,
      status TEXT NOT NULL,
      linked_candidate_case_id TEXT,
      candidate_match_note TEXT,
      human_verified_by TEXT,
      human_verified_at TEXT,
      consent_for_notification INTEGER NOT NULL DEFAULT 0,
      notification_sent_at TEXT,
      registered_by_role TEXT NOT NULL,
      registered_by_name TEXT NOT NULL,
      created_at_client TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      audit_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS source_snapshots (
      source_id TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      retrieved_at TEXT NOT NULL,
      observation_timestamp TEXT
    );

    CREATE TABLE IF NOT EXISTS notification_logs (
      id TEXT PRIMARY KEY,
      channel TEXT NOT NULL,
      recipient_masked TEXT NOT NULL,
      template_type TEXT NOT NULL,
      status TEXT NOT NULL,
      message_preview TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS top10_acks (
      entity_id TEXT PRIMARY KEY,
      acknowledged_by TEXT NOT NULL,
      acknowledged_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS top10_actions (
      entity_id TEXT PRIMARY KEY,
      action_state TEXT NOT NULL DEFAULT 'open',
      assigned_team TEXT,
      escalation_note TEXT,
      actor_name TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS road_disruptions (
      id TEXT PRIMARY KEY,
      incident_id TEXT,
      road_name TEXT NOT NULL,
      segment_label TEXT NOT NULL,
      district_name TEXT NOT NULL,
      state_name TEXT NOT NULL DEFAULT '',
      obstruction_type TEXT NOT NULL,
      path_json TEXT NOT NULL,
      verification_status TEXT NOT NULL,
      source_name TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      photo_data_url TEXT,
      reported_by_name TEXT NOT NULL,
      verified_by_name TEXT,
      reported_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT,
      actor_role TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      detail_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hospital_referral_acks (
      id TEXT PRIMARY KEY,
      incident_id TEXT,
      rescue_request_id TEXT NOT NULL,
      facility_id TEXT NOT NULL,
      facility_name TEXT NOT NULL,
      careclock_record_id TEXT NOT NULL,
      acknowledged_by_user_id TEXT NOT NULL,
      acknowledged_by_name TEXT NOT NULL,
      acknowledged_at TEXT NOT NULL,
      UNIQUE(rescue_request_id, facility_id)
    );
  `);

  // Safe migrations for existing pre-upgrade DBs
  safeAddColumn(db, 'incidents', 'training_scenario_id TEXT');
  safeAddColumn(db, 'incidents', 'severity TEXT');
  safeAddColumn(db, 'incidents', 'affected_people INTEGER');
  safeAddColumn(db, 'incidents', 'assistance_required_json TEXT');
  safeAddColumn(db, 'incidents', 'description TEXT');
  safeAddColumn(db, 'staff_users', 'hospital_facility_id TEXT');
  safeAddColumn(db, 'incidents', 'pincode TEXT');
  safeAddColumn(db, 'operational_facilities', 'incident_id TEXT');
  safeAddColumn(db, 'operational_facilities', 'ventilators_available INTEGER');
  safeAddColumn(db, 'operational_facilities', "oxygen_status TEXT NOT NULL DEFAULT 'unknown'");
  safeAddColumn(db, 'operational_facilities', "dialysis_status TEXT NOT NULL DEFAULT 'unknown'");
  safeAddColumn(db, 'operational_facilities', 'verification_authority TEXT');
  safeAddColumn(db, 'facility_dependencies', 'incident_id TEXT');
  safeAddColumn(db, 'facility_dependencies', "state_name TEXT NOT NULL DEFAULT ''");
  safeAddColumn(db, 'careclock_records', 'incident_id TEXT');
  safeAddColumn(db, 'careclock_records', "state_name TEXT NOT NULL DEFAULT ''");
  safeAddColumn(db, 'careclock_records', "audit_json TEXT NOT NULL DEFAULT '[]'");
  safeAddColumn(db, 'rescue_units', 'incident_id TEXT');
  safeAddColumn(db, 'rescue_units', "state_name TEXT NOT NULL DEFAULT ''");
  safeAddColumn(db, 'rescue_units', "resource_category TEXT NOT NULL DEFAULT 'ambulance'");
  safeAddColumn(db, 'rescue_units', 'oxygen_unit_status TEXT');
  safeAddColumn(db, 'rescue_requests', 'incident_id TEXT');
  safeAddColumn(db, 'rescue_requests', 'client_temp_id TEXT');
  safeAddColumn(db, 'rescue_requests', "claim_code_hash TEXT NOT NULL DEFAULT ''");
  safeAddColumn(db, 'rescue_requests', "contact_phone_masked TEXT NOT NULL DEFAULT ''");
  safeAddColumn(db, 'rescue_requests', "state_name TEXT NOT NULL DEFAULT ''");
  safeAddColumn(db, 'rescue_requests', 'rejection_reason TEXT');
  safeAddColumn(db, 'rescue_requests', 'assigned_unit_id TEXT');
  safeAddColumn(db, 'rescue_requests', 'target_facility_id TEXT');
  safeAddColumn(db, 'rescue_requests', 'target_facility_name TEXT');
  safeAddColumn(db, 'rescue_requests', 'photo_data_url TEXT');
  safeAddColumn(db, 'rescue_requests', 'possible_duplicate_of TEXT');
  safeAddColumn(db, 'rescue_requests', "spam_flags_json TEXT NOT NULL DEFAULT '[]'");
  safeAddColumn(db, 'rescue_requests', 'responder_last_lat REAL');
  safeAddColumn(db, 'rescue_requests', 'responder_last_lng REAL');
  safeAddColumn(db, 'rescue_requests', 'responder_location_at TEXT');
  safeAddColumn(db, 'rescue_requests', 'escalated_at TEXT');
  safeAddColumn(db, 'rescue_requests', 'escalation_count INTEGER NOT NULL DEFAULT 0');
  safeAddColumn(db, 'rescue_requests', 'escalation_note TEXT');
  safeAddColumn(db, 'rescue_requests', 'escalation_deadline_at TEXT');
  safeAddColumn(db, 'rescue_requests', 'created_at_client TEXT');
  safeAddColumn(db, 'rescue_requests', "audit_json TEXT NOT NULL DEFAULT '[]'");
  safeAddColumn(db, 'familylink_cases', 'incident_id TEXT');
  safeAddColumn(db, 'familylink_cases', "state_name TEXT NOT NULL DEFAULT ''");
  safeAddColumn(db, 'familylink_cases', 'client_temp_id TEXT');
  safeAddColumn(db, 'familylink_cases', "claim_code_hash TEXT NOT NULL DEFAULT ''");
  safeAddColumn(db, 'familylink_cases', 'consent_lat REAL');
  safeAddColumn(db, 'familylink_cases', 'consent_lng REAL');
  safeAddColumn(db, 'familylink_cases', 'photo_data_url TEXT');
  safeAddColumn(db, 'familylink_cases', 'shelter_or_facility_name TEXT');
  safeAddColumn(db, 'familylink_cases', 'linked_candidate_case_id TEXT');
  safeAddColumn(db, 'familylink_cases', 'candidate_match_note TEXT');
  safeAddColumn(db, 'familylink_cases', 'human_verified_by TEXT');
  safeAddColumn(db, 'familylink_cases', 'human_verified_at TEXT');
  safeAddColumn(db, 'familylink_cases', 'consent_for_notification INTEGER NOT NULL DEFAULT 0');
  safeAddColumn(db, 'familylink_cases', 'notification_sent_at TEXT');
  safeAddColumn(db, 'familylink_cases', 'created_at_client TEXT');
  safeAddColumn(db, 'familylink_cases', "audit_json TEXT NOT NULL DEFAULT '[]'");
  safeAddColumn(db, 'road_disruptions', 'from_location TEXT');
  safeAddColumn(db, 'road_disruptions', 'to_location TEXT');
  safeAddColumn(db, 'road_disruptions', 'severity TEXT');
  safeAddColumn(db, 'road_disruptions', 'alternate_route_label TEXT');
  safeAddColumn(db, 'road_disruptions', 'alternate_path_json TEXT');
  safeAddColumn(db, 'road_disruptions', 'evidence_url TEXT');

  // Migrate legacy claim_secret_hash columns & audit tables if present from earlier schema versions
  const migrateClaimSecretColumn = (tableName: 'rescue_requests' | 'familylink_cases') => {
    const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
    if (cols.some((c) => c.name === 'claim_secret_hash')) {
      db.exec(`
        UPDATE ${tableName}
        SET claim_code_hash = claim_secret_hash
        WHERE (claim_code_hash IS NULL OR claim_code_hash = '') AND claim_secret_hash IS NOT NULL;
      `);
      db.exec(`ALTER TABLE ${tableName} DROP COLUMN claim_secret_hash;`);
    }
  };
  migrateClaimSecretColumn('rescue_requests');
  migrateClaimSecretColumn('familylink_cases');

  const backfillLegacyAuditTable = (
    auditTable: 'careclock_audit' | 'rescue_audit' | 'familylink_audit',
    fkColumn: 'record_id' | 'request_id' | 'case_id',
    targetTable: 'careclock_records' | 'rescue_requests' | 'familylink_cases'
  ) => {
    const exists = db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`)
      .get(auditTable) as { name: string } | undefined;
    if (!exists) return;
    const rows = db
      .prepare(`SELECT id, ${fkColumn} AS target_id, timestamp, actor_role, actor_name, action, note FROM ${auditTable} ORDER BY timestamp DESC`)
      .all() as Array<{
        id: string;
        target_id: string;
        timestamp: string;
        actor_role: string;
        actor_name: string;
        action: string;
        note: string | null;
      }>;
    if (rows.length === 0) return;
    const grouped = new Map<string, AuditEntry[]>();
    for (const r of rows) {
      const list = grouped.get(r.target_id) ?? [];
      list.push({
        id: r.id,
        timestamp: r.timestamp,
        actorRole: r.actor_role as UserRole,
        actorName: r.actor_name,
        action: r.action,
        note: r.note || undefined,
      });
      grouped.set(r.target_id, list);
    }
    const updateStmt = db.prepare(`UPDATE ${targetTable} SET audit_json = ? WHERE id = ? AND (audit_json IS NULL OR audit_json = '[]')`);
    for (const [targetId, entries] of grouped.entries()) {
      updateStmt.run(JSON.stringify(entries), targetId);
    }
  };
  backfillLegacyAuditTable('careclock_audit', 'record_id', 'careclock_records');
  backfillLegacyAuditTable('rescue_audit', 'request_id', 'rescue_requests');
  backfillLegacyAuditTable('familylink_audit', 'case_id', 'familylink_cases');

  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_rescue_client_temp_id ON rescue_requests(client_temp_id) WHERE client_temp_id IS NOT NULL`);
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_family_client_temp_id ON familylink_cases(client_temp_id) WHERE client_temp_id IS NOT NULL`);

  dbInstance = db;
  return dbInstance;
}

export function getDbPath(): string {
  return DB_PATH;
}

export function createDatabaseBackupFile(): string {
  const db = getDb();
  const backupPath = path.resolve(path.dirname(DB_PATH), `suraksha-backup-${Date.now()}.db`);
  db.exec(`PRAGMA wal_checkpoint(TRUNCATE);`);
  fs.copyFileSync(DB_PATH, backupPath);
  return backupPath;
}

export function logAuditEvent(
  actorRole: UserRole,
  actorName: string,
  entityType: string,
  entityId: string,
  action: string,
  detail: Record<string, unknown> = {},
  actorUserId: string | null = null
) {
  const db = getDb();
  db.prepare(
    `INSERT INTO audit_events (id, actor_user_id, actor_role, actor_name, entity_type, entity_id, action, detail_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    generateId('AUD'),
    actorUserId,
    actorRole,
    actorName,
    entityType,
    entityId,
    action,
    JSON.stringify(detail),
    new Date().toISOString()
  );
}

// ---------- Staff Auth & RBAC ----------

export function hasInitialAdmin(): boolean {
  const db = getDb();
  const row = db
    .prepare(`SELECT COUNT(*) AS cnt FROM staff_users WHERE role = 'admin' AND status = 'active'`)
    .get() as { cnt: number };
  return (row?.cnt ?? 0) > 0;
}

export function hasInitialHospitalStaff(): boolean {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM staff_users WHERE role = 'hospital_staff' AND status = 'active' AND id NOT IN (?, ?, ?)`
    )
    .get(...DEMO_USER_IDS) as { cnt: number };
  return (row?.cnt ?? 0) > 0;
}

export function hasInitialRescueAdmin(): boolean {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM staff_users WHERE role = 'rescue_admin' AND status = 'active' AND id NOT IN (?, ?, ?)`
    )
    .get(...DEMO_USER_IDS) as { cnt: number };
  return (row?.cnt ?? 0) > 0;
}

function mapStaffUser(row: Record<string, unknown>): StaffUser {
  return {
    id: String(row.id),
    fullName: String(row.full_name),
    emailOrPhone: String(row.email_or_phone),
    role: row.role as UserRole,
    organization: String(row.organization),
    hospitalFacilityId: row.hospital_facility_id ? String(row.hospital_facility_id) : null,
    stateName: String(row.state_name),
    districtName: String(row.district_name),
    status: row.status as StaffUser['status'],
    createdAt: String(row.created_at),
    approvedByName: row.approved_by_name ? String(row.approved_by_name) : null,
    approvedAt: row.approved_at ? String(row.approved_at) : null,
  };
}

export function normalizeScopeName(value?: string | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\b(district|state|ut|hospital|chc|phc)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function isNationalScopeUser(user: Pick<StaffUser, 'stateName' | 'districtName'>): boolean {
  const st = normalizeScopeName(user.stateName);
  return !st || st === 'india' || st === 'all india' || st === 'national';
}

export function isLocationInRescueAdminRegion(
  recordState: string | null | undefined,
  recordDistrict: string | null | undefined,
  user: Pick<StaffUser, 'role' | 'stateName' | 'districtName'>
): boolean {
  if (user.role !== 'rescue_admin') return true;
  if (isNationalScopeUser(user)) return true;
  const userState = normalizeScopeName(user.stateName);
  const recState = normalizeScopeName(recordState);
  if (recState && userState && recState !== userState) {
    return false;
  }
  const userDistRaw = String(user.districtName || '').trim().toLowerCase();
  const isStatewideDist =
    !userDistRaw ||
    userDistRaw === 'all' ||
    userDistRaw === 'all districts' ||
    userDistRaw === 'all india' ||
    userDistRaw === 'statewide';
  if (isStatewideDist) {
    return Boolean(recState && userState && recState === userState);
  }
  const userDist = normalizeScopeName(user.districtName);
  const recDist = normalizeScopeName(recordDistrict);
  if (!recDist) return false;
  return recDist === userDist || recDist.includes(userDist) || userDist.includes(recDist);
}

export function isHospitalRecordForUser(
  target: {
    facilityId?: string | null;
    facilityName?: string | null;
    stateName?: string | null;
    district?: string | null;
  },
  user: Pick<StaffUser, 'role' | 'organization' | 'hospitalFacilityId' | 'stateName' | 'districtName'>
): boolean {
  if (user.role !== 'hospital_staff') return true;
  if (
    user.hospitalFacilityId &&
    target.facilityId &&
    target.facilityId !== 'CUSTOM' &&
    user.hospitalFacilityId === target.facilityId
  ) {
    return true;
  }
  const userOrg = normalizeScopeName(user.organization);
  const recFac = normalizeScopeName(target.facilityName);
  if (!userOrg || !recFac) return false;
  if (
    userOrg !== recFac &&
    !(userOrg.length >= 5 && recFac.length >= 5 && (recFac.includes(userOrg) || userOrg.includes(recFac)))
  ) {
    return false;
  }
  const userDist = normalizeScopeName(user.districtName);
  const recDist = normalizeScopeName(target.district);
  if (userDist && recDist && userDist !== recDist) {
    return false;
  }
  return true;
}

export function isCareClockRecordForUser(
  record: Pick<CareClockRecord, 'facilityId' | 'facilityName' | 'stateName' | 'district'>,
  user: Pick<StaffUser, 'role' | 'organization' | 'hospitalFacilityId' | 'stateName' | 'districtName'>
): boolean {
  return isHospitalRecordForUser(record, user);
}

export function createInitialAdmin(input: {
  fullName: string;
  emailOrPhone: string;
  password: string;
  organization: string;
  stateName: string;
  districtName: string;
}): StaffUser {
  const db = getDb();
  if (hasInitialAdmin()) {
    throw new Error('Initial System Administrator is already configured.');
  }
  const id = generateId('USR');
  const now = new Date().toISOString();
  const pwHash = hashPassword(input.password);
  db.prepare(
    `INSERT INTO staff_users (id, full_name, email_or_phone, password_hash, role, organization, state_name, district_name, status, created_at, approved_by_name, approved_at)
     VALUES (?, ?, ?, ?, 'admin', ?, ?, ?, 'active', ?, ?, ?)`
  ).run(
    id,
    input.fullName.trim(),
    input.emailOrPhone.trim().toLowerCase(),
    pwHash,
    input.organization.trim() || 'SURAKSHA Governance',
    input.stateName.trim() || 'National',
    input.districtName.trim() || 'All India',
    now,
    'Initial Setup',
    now
  );
  logAuditEvent('admin', input.fullName.trim(), 'staff_user', id, 'Initial System Administrator claimed', {}, id);
  const row = db.prepare(`SELECT * FROM staff_users WHERE id = ?`).get(id) as Record<string, unknown>;
  return mapStaffUser(row);
}

export function createInitialPortalAccount(input: {
  role: 'hospital_staff' | 'rescue_admin';
  fullName: string;
  emailOrPhone: string;
  password: string;
  organization: string;
  hospitalFacilityId?: string | null;
  stateName: string;
  districtName: string;
}): StaffUser {
  const db = getDb();
  if (input.role === 'hospital_staff' && hasInitialHospitalStaff()) {
    throw new Error('Initial Hospital Staff portal account is already configured. Register for administrator approval.');
  }
  if (input.role === 'rescue_admin' && hasInitialRescueAdmin()) {
    throw new Error('Initial Rescue Admin portal account is already configured. Register for administrator approval.');
  }
  const normalized = input.emailOrPhone.trim().toLowerCase();
  const existing = db.prepare(`SELECT id FROM staff_users WHERE email_or_phone = ?`).get(normalized);
  if (existing) {
    throw new Error('An account with that email or phone number already exists.');
  }
  const id = generateId('USR');
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO staff_users (
      id, full_name, email_or_phone, password_hash, role, organization, hospital_facility_id,
      state_name, district_name, status, created_at, approved_by_name, approved_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
  ).run(
    id,
    input.fullName.trim(),
    normalized,
    hashPassword(input.password),
    input.role,
    input.organization.trim(),
    input.hospitalFacilityId?.trim() || null,
    input.stateName.trim(),
    input.districtName.trim(),
    now,
    'Initial Portal Claim',
    now
  );
  logAuditEvent(
    input.role,
    input.fullName.trim(),
    'staff_user',
    id,
    `Initial ${input.role} portal account claimed`,
    { organization: input.organization.trim(), stateName: input.stateName.trim(), districtName: input.districtName.trim() },
    id
  );
  const row = db.prepare(`SELECT * FROM staff_users WHERE id = ?`).get(id) as Record<string, unknown>;
  return mapStaffUser(row);
}

export function registerStaffUser(input: {
  fullName: string;
  emailOrPhone: string;
  password: string;
  requestedRole: UserRole;
  organization: string;
  hospitalFacilityId?: string | null;
  stateName: string;
  districtName: string;
}): StaffUser {
  const db = getDb();
  if (input.requestedRole === 'citizen' || input.requestedRole === 'admin') {
    throw new Error('Staff onboarding applies to hospital staff, hospital in-charge, rescue admin, coordinator, or responder roles.');
  }
  const normalized = input.emailOrPhone.trim().toLowerCase();
  const existing = db.prepare(`SELECT id FROM staff_users WHERE email_or_phone = ?`).get(normalized);
  if (existing) {
    throw new Error('An account with that email or phone number already exists.');
  }
  const id = generateId('USR');
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO staff_users (
      id, full_name, email_or_phone, password_hash, role, organization, hospital_facility_id,
      state_name, district_name, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
  ).run(
    id,
    input.fullName.trim(),
    normalized,
    hashPassword(input.password),
    input.requestedRole,
    input.organization.trim(),
    input.hospitalFacilityId?.trim() || null,
    input.stateName.trim(),
    input.districtName.trim(),
    now
  );
  logAuditEvent('citizen', input.fullName.trim(), 'staff_user', id, `Requested staff account (${input.requestedRole})`, {}, id);
  const row = db.prepare(`SELECT * FROM staff_users WHERE id = ?`).get(id) as Record<string, unknown>;
  return mapStaffUser(row);
}

export function authenticateStaffUser(
  emailOrPhone: string,
  password: string
): { user: StaffUser; token: string; expiresAt: string } | null {
  const db = getDb();
  const normalized = emailOrPhone.trim().toLowerCase();
  const row = db.prepare(`SELECT * FROM staff_users WHERE email_or_phone = ?`).get(normalized) as
    | (Record<string, unknown> & { password_hash: string; status: string })
    | undefined;
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  if (row.status === 'pending') {
    throw new Error('Account is pending activation by a System Administrator or District Coordinator.');
  }
  if (row.status === 'disabled') {
    throw new Error('Account is disabled. Contact your System Administrator.');
  }
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(token);
  const now = Date.now();
  const expiresAt = new Date(now + 12 * 60 * 60 * 1000).toISOString();
  db.prepare(`INSERT INTO staff_sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`).run(
    generateId('SES'),
    String(row.id),
    tokenHash,
    expiresAt,
    new Date(now).toISOString()
  );
  // Clean expired sessions opportunistically
  db.prepare(`DELETE FROM staff_sessions WHERE expires_at < ?`).run(new Date(now).toISOString());
  return { user: mapStaffUser(row), token, expiresAt };
}

export function verifyStaffSessionToken(token: string): { user: StaffUser; expiresAt: string } | null {
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.*, s.expires_at AS session_expires_at
       FROM staff_sessions s
       JOIN staff_users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(sha256Hex(token)) as (Record<string, unknown> & { session_expires_at: string; status: string }) | undefined;

  if (!row) return null;
  if (Date.parse(row.session_expires_at) < Date.now()) {
    db.prepare(`DELETE FROM staff_sessions WHERE token_hash = ?`).run(sha256Hex(token));
    return null;
  }
  if (row.status !== 'active') return null;
  return { user: mapStaffUser(row), expiresAt: row.session_expires_at };
}

export const DEMO_COORDINATOR_USER_ID = 'USR-DEMO-COORD';
export const DEMO_HOSPITAL_STAFF_USER_ID = 'USR-DEMO-HOSP';
export const DEMO_RESCUE_ADMIN_USER_ID = 'USR-DEMO-RESCUE';
export const DEMO_USER_IDS = [
  DEMO_COORDINATOR_USER_ID,
  DEMO_HOSPITAL_STAFF_USER_ID,
  DEMO_RESCUE_ADMIN_USER_ID,
] as const;

export function isDemoUser(user: Pick<StaffUser, 'id'> | null | undefined): boolean {
  return Boolean(user && (DEMO_USER_IDS as readonly string[]).includes(user.id));
}

export function isDemoCoordinatorUser(user: Pick<StaffUser, 'id'> | null | undefined): boolean {
  return isDemoUser(user);
}

export function createDemoRoleSession(
  targetRole: 'coordinator' | 'hospital_staff' | 'rescue_admin',
  incidentId?: string | null
): { user: StaffUser; token: string; expiresAt: string } {
  const db = getDb();
  const nowIso = new Date().toISOString();

  let userId: string = DEMO_COORDINATOR_USER_ID;
  let fullName = 'Chamoli Demo Coordinator';
  let email = 'demo.coordinator@chamoli.suraksha.local';
  let organization = 'Chamoli DDMA Training Sandbox';
  let hospitalFacilityId: string | null = null;
  let stateName = 'Uttarakhand';
  let districtName = 'Chamoli';

  if (incidentId) {
    const inc = getIncidentById(incidentId);
    if (inc?.isTraining) {
      stateName = inc.stateName || stateName;
      districtName = inc.districtName || districtName;
    }
  }

  if (targetRole === 'hospital_staff') {
    userId = DEMO_HOSPITAL_STAFF_USER_ID;
    fullName = 'Chamoli Demo Hospital Staff';
    email = 'demo.hospital@chamoli.suraksha.local';
    const trainingFacs = incidentId ? listOperationalFacilities(incidentId, true) : [];
    const chamoliFac =
      trainingFacs.find((f) => f.name.toLowerCase().includes('chamoli') || f.name.toLowerCase().includes('gopeshwar')) ||
      trainingFacs[0] ||
      null;
    hospitalFacilityId = chamoliFac?.id ?? null;
    organization = chamoliFac?.name || 'Chamoli / Gopeshwar District Referral Hospital';
    if (chamoliFac) {
      stateName = chamoliFac.stateName || stateName;
      districtName = chamoliFac.districtName || districtName;
    }
  } else if (targetRole === 'rescue_admin') {
    userId = DEMO_RESCUE_ADMIN_USER_ID;
    fullName = 'Chamoli Demo Rescue Admin';
    email = 'demo.rescueadmin@chamoli.suraksha.local';
    organization = 'Chamoli Rescue Command Sandbox';
    hospitalFacilityId = null;
  }

  const existing = db.prepare(`SELECT id FROM staff_users WHERE id = ?`).get(userId);
  if (!existing) {
    db.prepare(
      `INSERT INTO staff_users (
        id, full_name, email_or_phone, password_hash, role, organization, hospital_facility_id,
        state_name, district_name, status, created_at, approved_by_name, approved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
    ).run(
      userId,
      fullName,
      email,
      hashPassword(crypto.randomBytes(24).toString('hex')),
      targetRole,
      organization,
      hospitalFacilityId,
      stateName,
      districtName,
      nowIso,
      'System Guided Demo Sandbox',
      nowIso
    );
  } else {
    db.prepare(
      `UPDATE staff_users
       SET full_name = ?, role = ?, organization = ?, hospital_facility_id = ?, state_name = ?, district_name = ?, status = 'active'
       WHERE id = ?`
    ).run(fullName, targetRole, organization, hospitalFacilityId, stateName, districtName, userId);
  }

  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(token);
  const now = Date.now();
  const expiresAt = new Date(now + 4 * 60 * 60 * 1000).toISOString();
  db.prepare(`INSERT INTO staff_sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`).run(
    generateId('SES'),
    userId,
    tokenHash,
    expiresAt,
    new Date(now).toISOString()
  );
  db.prepare(`DELETE FROM staff_sessions WHERE expires_at < ?`).run(new Date(now).toISOString());

  const userRow = db.prepare(`SELECT * FROM staff_users WHERE id = ?`).get(userId) as Record<string, unknown>;
  return { user: mapStaffUser(userRow), token, expiresAt };
}

export function createDemoCoordinatorSession(incidentId?: string | null): {
  user: StaffUser;
  token: string;
  expiresAt: string;
} {
  return createDemoRoleSession('coordinator', incidentId);
}

export function revokeAllDemoSessions() {
  const db = getDb();
  db.prepare(`DELETE FROM staff_sessions WHERE user_id IN (?, ?, ?)`).run(...DEMO_USER_IDS);
}

export function revokeStaffSession(token: string) {
  if (!token) return;
  const db = getDb();
  db.prepare(`DELETE FROM staff_sessions WHERE token_hash = ?`).run(sha256Hex(token));
}

export function listStaffUsers(): StaffUser[] {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM staff_users WHERE id NOT IN (?, ?, ?) ORDER BY created_at DESC`)
    .all(...DEMO_USER_IDS) as Record<string, unknown>[];
  return rows.map(mapStaffUser);
}

export function updateStaffUserStatusOrRole(
  userId: string,
  updates: { status?: StaffUser['status']; role?: UserRole },
  approverName: string
): StaffUser | null {
  const db = getDb();
  const existing = db.prepare(`SELECT * FROM staff_users WHERE id = ?`).get(userId) as Record<string, unknown> | undefined;
  if (!existing) return null;
  const nextStatus = updates.status ?? (existing.status as StaffUser['status']);
  const nextRole = updates.role ?? (existing.role as UserRole);
  const now = new Date().toISOString();
  db.prepare(`UPDATE staff_users SET status = ?, role = ?, approved_by_name = ?, approved_at = ? WHERE id = ?`).run(
    nextStatus,
    nextRole,
    approverName,
    now,
    userId
  );
  if (nextStatus === 'disabled') {
    db.prepare(`DELETE FROM staff_sessions WHERE user_id = ?`).run(userId);
  }
  const updated = db.prepare(`SELECT * FROM staff_users WHERE id = ?`).get(userId) as Record<string, unknown>;
  return mapStaffUser(updated);
}

// ---------- Incidents ----------

function mapIncident(row: Record<string, unknown>): IncidentContext {
  let assistanceRequired: IncidentContext['assistanceRequired'];
  if (row.assistance_required_json) {
    try {
      const parsed = JSON.parse(String(row.assistance_required_json));
      if (Array.isArray(parsed)) {
        assistanceRequired = parsed as IncidentContext['assistanceRequired'];
      }
    } catch {
      assistanceRequired = undefined;
    }
  }
  return {
    id: String(row.id),
    locationName: String(row.location_name),
    stateName: String(row.state_name),
    districtName: String(row.district_name),
    lat: Number(row.lat),
    lng: Number(row.lng),
    disasterType: row.disaster_type as IncidentContext['disasterType'],
    severity: row.severity ? (String(row.severity) as IncidentContext['severity']) : undefined,
    affectedPeople:
      row.affected_people !== null && row.affected_people !== undefined
        ? Number(row.affected_people)
        : null,
    assistanceRequired,
    description: row.description ? String(row.description) : null,
    pincode: row.pincode ? String(row.pincode) : null,
    radiusKm: Number(row.radius_km) as IncidentContext['radiusKm'],
    isTraining: Number(row.is_training) === 1,
    trainingScenarioId: row.training_scenario_id ? String(row.training_scenario_id) : null,
    createdByName: String(row.created_by_name),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listIncidents(includeTraining = false): IncidentContext[] {
  const db = getDb();
  const sql = includeTraining
    ? `SELECT * FROM incidents ORDER BY updated_at DESC LIMIT 40`
    : `SELECT * FROM incidents WHERE is_training = 0 ORDER BY updated_at DESC LIMIT 40`;
  const rows = db.prepare(sql).all() as Record<string, unknown>[];
  return rows.map(mapIncident);
}

export function getIncidentById(id: string): IncidentContext | null {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  return row ? mapIncident(row) : null;
}

export function createIncident(
  input: CreateIncidentInput,
  createdByName: string,
  options?: { isTraining?: boolean; trainingScenarioId?: string | null; customId?: string }
): IncidentContext {
  const db = getDb();
  const id = options?.customId || generateId(options?.isTraining ? 'TRN-INC' : 'INC');
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO incidents (
      id, location_name, state_name, district_name, lat, lng, disaster_type,
      severity, affected_people, assistance_required_json, description, pincode,
      radius_km, is_training, training_scenario_id, created_by_name, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.locationName.trim(),
    input.stateName.trim(),
    input.districtName.trim(),
    input.lat,
    input.lng,
    input.disasterType,
    input.severity ?? null,
    typeof input.affectedPeople === 'number' && Number.isFinite(input.affectedPeople)
      ? Math.max(0, Math.round(input.affectedPeople))
      : null,
    Array.isArray(input.assistanceRequired) ? JSON.stringify(input.assistanceRequired) : null,
    input.description ? input.description.trim() : null,
    input.pincode ? input.pincode.trim() : null,
    input.radiusKm,
    options?.isTraining ? 1 : 0,
    options?.trainingScenarioId ?? null,
    createdByName,
    now,
    now
  );
  return getIncidentById(id)!;
}

export function updateIncidentRadius(
  id: string,
  radiusKm: IncidentContext['radiusKm']
): IncidentContext | null {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`UPDATE incidents SET radius_km = ?, updated_at = ? WHERE id = ?`).run(
    radiusKm,
    now,
    id
  );
  return getIncidentById(id);
}

// ---------- Operational Facilities & Bulk Import ----------

function deriveAvailabilityStatus(
  explicitStatus: unknown,
  numericValue: number | null,
  thresholdLow: number
): AvailabilityStatus {
  if (
    explicitStatus === 'available' ||
    explicitStatus === 'limited' ||
    explicitStatus === 'unavailable' ||
    explicitStatus === 'unknown'
  ) {
    return explicitStatus;
  }
  if (numericValue === null) return 'unknown';
  if (numericValue <= 0) return 'unavailable';
  if (numericValue < thresholdLow) return 'limited';
  return 'available';
}

function mapFacility(row: Record<string, unknown>): OperationalFacility {
  const dialysisStations =
    row.dialysis_stations === null || row.dialysis_stations === undefined ? null : Number(row.dialysis_stations);
  const oxygenHours =
    row.oxygen_available_hours === null || row.oxygen_available_hours === undefined ? null : Number(row.oxygen_available_hours);
  return {
    id: String(row.id),
    incidentId: row.incident_id ? String(row.incident_id) : null,
    name: String(row.name),
    facilityType: String(row.facility_type),
    stateName: String(row.state_name),
    districtName: String(row.district_name),
    address: String(row.address || ''),
    phone: String(row.phone || ''),
    lat: Number(row.lat),
    lng: Number(row.lng),
    emergencyCapable: row.emergency_capable === null || row.emergency_capable === undefined ? null : Number(row.emergency_capable) === 1,
    icuBedsTotal: row.icu_beds_total === null || row.icu_beds_total === undefined ? null : Number(row.icu_beds_total),
    icuBedsAvailable: row.icu_beds_available === null || row.icu_beds_available === undefined ? null : Number(row.icu_beds_available),
    ventilatorsAvailable:
      row.ventilators_available === null || row.ventilators_available === undefined
        ? null
        : Number(row.ventilators_available),
    dialysisStations,
    dialysisStatus: deriveAvailabilityStatus(row.dialysis_status, dialysisStations, 3),
    oxygenAvailableHours: oxygenHours,
    oxygenStatus: deriveAvailabilityStatus(row.oxygen_status, oxygenHours, 8),
    backupPowerHours: row.backup_power_hours === null || row.backup_power_hours === undefined ? null : Number(row.backup_power_hours),
    operationalStatus: (row.operational_status as OperationalFacility['operationalStatus']) || 'unknown',
    verificationStatus: (row.verification_status as OperationalFacility['verificationStatus']) || 'Unverified',
    verificationAuthority: row.verification_authority ? String(row.verification_authority) : null,
    sourceNote: String(row.source_note || ''),
    verifiedByName: row.verified_by_name ? String(row.verified_by_name) : null,
    verifiedAt: row.verified_at ? String(row.verified_at) : null,
    updatedAt: String(row.updated_at),
  };
}

export function listOperationalFacilities(incidentId?: string | null, includeTraining = false): OperationalFacility[] {
  const db = getDb();
  let rows: Record<string, unknown>[];
  if (incidentId && incidentId.startsWith('TRN-')) {
    rows = db
      .prepare(`SELECT * FROM operational_facilities WHERE incident_id = ? ORDER BY updated_at DESC`)
      .all(incidentId) as Record<string, unknown>[];
  } else if (incidentId) {
    rows = db
      .prepare(
        `SELECT * FROM operational_facilities
         WHERE (incident_id = ? OR incident_id IS NULL)
           AND (incident_id IS NULL OR incident_id NOT LIKE 'TRN-%')
         ORDER BY updated_at DESC`
      )
      .all(incidentId) as Record<string, unknown>[];
  } else if (includeTraining) {
    rows = db.prepare(`SELECT * FROM operational_facilities ORDER BY updated_at DESC`).all() as Record<string, unknown>[];
  } else {
    rows = db
      .prepare(`SELECT * FROM operational_facilities WHERE (incident_id IS NULL OR incident_id NOT LIKE 'TRN-%') ORDER BY updated_at DESC`)
      .all() as Record<string, unknown>[];
  }
  return rows.map(mapFacility);
}

export function upsertOperationalFacility(input: {
  id?: string;
  incidentId?: string | null;
  name: string;
  facilityType: string;
  stateName: string;
  districtName: string;
  address: string;
  phone: string;
  lat: number;
  lng: number;
  emergencyCapable: boolean | null;
  icuBedsTotal?: number | null;
  icuBedsAvailable: number | null;
  ventilatorsAvailable?: number | null;
  dialysisStations: number | null;
  dialysisStatus?: AvailabilityStatus;
  oxygenAvailableHours: number | null;
  oxygenStatus?: AvailabilityStatus;
  backupPowerHours: number | null;
  operationalStatus: OperationalFacility['operationalStatus'];
  verificationStatus: OperationalFacility['verificationStatus'];
  verificationAuthority?: string | null;
  sourceNote: string;
  verifiedByName?: string | null;
}): OperationalFacility {
  const db = getDb();
  const id = input.id || generateId('FAC');
  const now = new Date().toISOString();
  const verifiedAt = input.verificationStatus === 'Verified' ? now : null;
  const dialysisStatus = deriveAvailabilityStatus(input.dialysisStatus, input.dialysisStations, 3);
  const oxygenStatus = deriveAvailabilityStatus(input.oxygenStatus, input.oxygenAvailableHours, 8);
  db.prepare(
    `INSERT INTO operational_facilities (
      id, incident_id, name, facility_type, state_name, district_name, address, phone, lat, lng,
      emergency_capable, icu_beds_total, icu_beds_available, ventilators_available, dialysis_stations, dialysis_status,
      oxygen_available_hours, oxygen_status, backup_power_hours, operational_status, verification_status,
      verification_authority, source_note, verified_by_name, verified_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      emergency_capable = excluded.emergency_capable,
      icu_beds_total = excluded.icu_beds_total,
      icu_beds_available = excluded.icu_beds_available,
      ventilators_available = excluded.ventilators_available,
      dialysis_stations = excluded.dialysis_stations,
      dialysis_status = excluded.dialysis_status,
      oxygen_available_hours = excluded.oxygen_available_hours,
      oxygen_status = excluded.oxygen_status,
      backup_power_hours = excluded.backup_power_hours,
      operational_status = excluded.operational_status,
      verification_status = excluded.verification_status,
      verification_authority = excluded.verification_authority,
      source_note = excluded.source_note,
      verified_by_name = excluded.verified_by_name,
      verified_at = excluded.verified_at,
      updated_at = excluded.updated_at`
  ).run(
    id,
    input.incidentId ?? null,
    input.name.trim(),
    input.facilityType.trim(),
    input.stateName.trim(),
    input.districtName.trim(),
    input.address.trim(),
    input.phone.trim(),
    input.lat,
    input.lng,
    input.emergencyCapable === null ? null : input.emergencyCapable ? 1 : 0,
    input.icuBedsTotal ?? null,
    input.icuBedsAvailable ?? null,
    input.ventilatorsAvailable ?? null,
    input.dialysisStations ?? null,
    dialysisStatus,
    input.oxygenAvailableHours ?? null,
    oxygenStatus,
    input.backupPowerHours ?? null,
    input.operationalStatus,
    input.verificationStatus,
    input.verificationAuthority ?? (input.verificationStatus === 'Verified' ? 'District EOC / Hospital Nodal' : null),
    input.sourceNote,
    input.verifiedByName ?? null,
    verifiedAt,
    now
  );
  const row = db.prepare(`SELECT * FROM operational_facilities WHERE id = ?`).get(id) as Record<string, unknown>;
  return mapFacility(row);
}

export function verifyOperationalFacility(id: string, verifierName: string): OperationalFacility | null {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE operational_facilities SET verification_status = 'Verified', verification_authority = COALESCE(verification_authority, 'Authorised Coordinator Sign-off'), verified_by_name = ?, verified_at = ?, updated_at = ? WHERE id = ?`
  ).run(verifierName, now, now, id);
  const row = db.prepare(`SELECT * FROM operational_facilities WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  return row ? mapFacility(row) : null;
}

// ---------- CareGraph Facility Dependencies ----------

function mapFacilityDependency(row: Record<string, unknown>): AuthorisedFacilityDependency {
  return {
    id: String(row.id),
    incidentId: row.incident_id ? String(row.incident_id) : null,
    facilityId: String(row.facility_id),
    facilityName: String(row.facility_name),
    stateName: String(row.state_name || ''),
    district: String(row.district),
    dependencyType: row.dependency_type as AuthorisedFacilityDependency['dependencyType'],
    supplierOrAssetName: String(row.supplier_or_asset_name),
    reserveHours: row.reserve_hours === null ? null : Number(row.reserve_hours),
    corridorName: String(row.corridor_name),
    status: row.status as AuthorisedFacilityDependency['status'],
    evidenceStatus: (row.evidence_status === 'Verified' || row.evidence_status === 'Human verified' ? 'Verified' : 'Reported'),
    notes: String(row.notes),
    submittedByRole: row.submitted_by_role as UserRole,
    submittedByName: String(row.submitted_by_name),
    verifiedByName: row.verified_by_name ? String(row.verified_by_name) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listFacilityDependencies(incidentId?: string | null): AuthorisedFacilityDependency[] {
  const db = getDb();
  let rows: Record<string, unknown>[];
  if (incidentId && incidentId.startsWith('TRN-')) {
    rows = db
      .prepare(`SELECT * FROM facility_dependencies WHERE incident_id = ? ORDER BY updated_at DESC`)
      .all(incidentId) as Record<string, unknown>[];
  } else if (incidentId) {
    rows = db
      .prepare(
        `SELECT * FROM facility_dependencies
         WHERE (incident_id = ? OR incident_id IS NULL)
           AND (incident_id IS NULL OR incident_id NOT LIKE 'TRN-%')
         ORDER BY updated_at DESC`
      )
      .all(incidentId) as Record<string, unknown>[];
  } else {
    rows = db
      .prepare(`SELECT * FROM facility_dependencies WHERE (incident_id IS NULL OR incident_id NOT LIKE 'TRN-%') ORDER BY updated_at DESC`)
      .all() as Record<string, unknown>[];
  }
  return rows.map(mapFacilityDependency);
}

export function createFacilityDependency(
  input: CreateFacilityDependencyInput,
  role: UserRole,
  actorName: string
): AuthorisedFacilityDependency {
  const db = getDb();
  const id = generateId('DEP');
  const now = new Date().toISOString();
  const verified = role === 'coordinator' || role === 'hospital_incharge' || role === 'admin';
  db.prepare(
    `INSERT INTO facility_dependencies (
      id, incident_id, facility_id, facility_name, state_name, district, dependency_type, supplier_or_asset_name,
      reserve_hours, corridor_name, status, evidence_status, notes, submitted_by_role, submitted_by_name, verified_by_name, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.incidentId ?? null,
    input.facilityId,
    input.facilityName,
    input.stateName,
    input.district,
    input.dependencyType,
    input.supplierOrAssetName,
    input.reserveHours,
    input.corridorName,
    input.status,
    verified ? 'Verified' : 'Reported',
    input.notes,
    role,
    actorName,
    verified ? actorName : null,
    now,
    now
  );
  const row = db.prepare(`SELECT * FROM facility_dependencies WHERE id = ?`).get(id) as Record<string, unknown>;
  return mapFacilityDependency(row);
}

export function verifyFacilityDependency(id: string, actorName: string): AuthorisedFacilityDependency | null {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE facility_dependencies SET evidence_status = 'Verified', verified_by_name = ?, updated_at = ? WHERE id = ?`
  ).run(actorName, now, id);
  const row = db.prepare(`SELECT * FROM facility_dependencies WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  return row ? mapFacilityDependency(row) : null;
}

// ---------- CareClock ----------

function parseAudit(raw: unknown): AuditEntry[] {
  if (typeof raw !== 'string') return [];
  try {
    return JSON.parse(raw) as AuditEntry[];
  } catch {
    return [];
  }
}

function mapCareClock(row: Record<string, unknown>): CareClockRecord {
  return {
    id: String(row.id),
    incidentId: row.incident_id ? String(row.incident_id) : null,
    maskedPatientRef: String(row.masked_patient_ref),
    facilityId: String(row.facility_id),
    facilityName: String(row.facility_name),
    stateName: String(row.state_name || ''),
    district: String(row.district),
    careCategory: row.care_category as CareClockRecord['careCategory'],
    priority: row.priority as CareClockRecord['priority'],
    dueAt: String(row.due_at),
    status: row.status as CareClockRecord['status'],
    supplyDependency: String(row.supply_dependency),
    clinicianNotes: String(row.clinician_notes),
    assignedClinician: String(row.assigned_clinician),
    createdByName: String(row.created_by_name),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    auditHistory: parseAudit(row.audit_json),
  };
}

export function getCareClockRecordById(id: string): CareClockRecord | null {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM careclock_records WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  return row ? mapCareClock(row) : null;
}

export function listCareClockRecords(incidentId?: string | null): CareClockRecord[] {
  const db = getDb();
  let rows: Record<string, unknown>[];
  if (incidentId && incidentId.startsWith('TRN-')) {
    rows = db
      .prepare(`SELECT * FROM careclock_records WHERE incident_id = ? ORDER BY due_at ASC`)
      .all(incidentId) as Record<string, unknown>[];
  } else if (incidentId) {
    rows = db
      .prepare(
        `SELECT * FROM careclock_records
         WHERE (incident_id = ? OR incident_id IS NULL)
           AND (incident_id IS NULL OR incident_id NOT LIKE 'TRN-%')
         ORDER BY due_at ASC`
      )
      .all(incidentId) as Record<string, unknown>[];
  } else {
    rows = db
      .prepare(`SELECT * FROM careclock_records WHERE (incident_id IS NULL OR incident_id NOT LIKE 'TRN-%') ORDER BY due_at ASC`)
      .all() as Record<string, unknown>[];
  }
  return rows.map(mapCareClock);
}

export function createCareClockRecord(
  input: CreateCareClockRecordInput,
  role: UserRole,
  actorName: string
): CareClockRecord {
  const db = getDb();
  const id = generateId('CC');
  const now = new Date().toISOString();
  const diffHours = (Date.parse(input.dueAt) - Date.now()) / 3_600_000;
  const initialStatus: CareClockRecord['status'] =
    diffHours <= 3 ? 'due_now' : diffHours <= 12 ? 'due_soon' : 'scheduled';
  const audit: AuditEntry[] = [
    {
      id: generateId('AUD'),
      timestamp: now,
      actorRole: role,
      actorName,
      action: `Created CareClock window (${input.careCategory})`,
    },
  ];
  db.prepare(
    `INSERT INTO careclock_records (
      id, incident_id, masked_patient_ref, facility_id, facility_name, state_name, district, care_category,
      priority, due_at, status, supply_dependency, clinician_notes, assigned_clinician, created_by_name, created_at, updated_at, audit_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.incidentId ?? null,
    input.maskedPatientRef.trim(),
    input.facilityId,
    input.facilityName,
    input.stateName,
    input.district,
    input.careCategory,
    input.priority,
    input.dueAt,
    initialStatus,
    (input.supplyDependency || '').trim(),
    (input.clinicianNotes || '').trim(),
    (input.assignedClinician || '').trim(),
    actorName,
    now,
    now,
    JSON.stringify(audit)
  );
  const row = db.prepare(`SELECT * FROM careclock_records WHERE id = ?`).get(id) as Record<string, unknown>;
  return mapCareClock(row);
}

export function updateCareClockStatus(
  id: string,
  status: CareClockRecord['status'],
  role: UserRole,
  actorName: string,
  note?: string
): CareClockRecord | null {
  const db = getDb();
  const existing = db.prepare(`SELECT * FROM careclock_records WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!existing) return null;
  const now = new Date().toISOString();
  const audit = parseAudit(existing.audit_json);
  audit.unshift({
    id: generateId('AUD'),
    timestamp: now,
    actorRole: role,
    actorName,
    action: `Updated CareClock status to ${status.replace(/_/g, ' ')}`,
    note,
  });
  db.prepare(`UPDATE careclock_records SET status = ?, updated_at = ?, audit_json = ? WHERE id = ?`).run(
    status,
    now,
    JSON.stringify(audit),
    id
  );
  const row = db.prepare(`SELECT * FROM careclock_records WHERE id = ?`).get(id) as Record<string, unknown>;
  return mapCareClock(row);
}

// ---------- RescueTrack ----------

function deriveResourceCategory(
  explicit: unknown,
  unitType: RescueUnit['unitType']
): RescueResourceCategory {
  if (
    explicit === 'ambulance' ||
    explicit === 'medical_vehicle' ||
    explicit === 'oxygen_unit' ||
    explicit === 'medical_supply'
  ) {
    return explicit;
  }
  if (unitType === 'Oxygen Logistics') return 'oxygen_unit';
  if (unitType === 'Blood / Cold-Chain Courier') return 'medical_supply';
  if (unitType === 'Mobile Medical Team' || unitType === 'NDRF / SDRF Boat') return 'medical_vehicle';
  return 'ambulance';
}

function mapRescueUnit(row: Record<string, unknown>): RescueUnit {
  const unitType = row.unit_type as RescueUnit['unitType'];
  return {
    id: String(row.id),
    incidentId: row.incident_id ? String(row.incident_id) : null,
    callSign: String(row.call_sign),
    resourceCategory: deriveResourceCategory(row.resource_category, unitType),
    unitType,
    baseDistrict: String(row.base_district),
    stateName: String(row.state_name || ''),
    status: row.status as RescueUnitStatus,
    oxygenUnitStatus: (row.oxygen_unit_status as OxygenUnitStatus | undefined) || undefined,
    gpsSharingAuthorised: Number(row.gps_sharing_authorised) === 1,
    lastLat: row.last_lat === null ? null : Number(row.last_lat),
    lastLng: row.last_lng === null ? null : Number(row.last_lng),
    lastLocationAt: row.last_location_at ? String(row.last_location_at) : null,
    registeredByName: String(row.registered_by_name),
    updatedAt: String(row.updated_at),
  };
}

function mapRescueRequest(row: Record<string, unknown>): RescueRequest {
  let spamFlags: string[] = [];
  try {
    spamFlags = JSON.parse(String(row.spam_flags_json || '[]'));
  } catch {
    spamFlags = [];
  }
  return {
    id: String(row.id),
    incidentId: row.incident_id ? String(row.incident_id) : null,
    clientTempId: row.client_temp_id ? String(row.client_temp_id) : null,
    referenceCode: String(row.reference_code),
    citizenAlias: String(row.citizen_alias),
    contactPhoneMasked: String(row.contact_phone_masked || ''),
    category: row.category as RescueRequest['category'],
    peopleCount: Number(row.people_count),
    stateName: String(row.state_name || ''),
    district: String(row.district),
    zoneName: String(row.zone_name),
    lat: row.lat === null ? null : Number(row.lat),
    lng: row.lng === null ? null : Number(row.lng),
    locationSource: row.location_source as RescueRequest['locationSource'],
    urgency: row.urgency as RescueRequest['urgency'],
    status: row.status as RequestStatus,
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : null,
    assignedUnitId: row.assigned_unit_id ? String(row.assigned_unit_id) : null,
    targetFacilityId: row.target_facility_id ? String(row.target_facility_id) : null,
    targetFacilityName: row.target_facility_name ? String(row.target_facility_name) : null,
    clinicalSummaryPublic: String(row.clinical_summary_public),
    clinicalDetailStaff: String(row.clinical_detail_staff),
    photoDataUrl: row.photo_data_url ? String(row.photo_data_url) : null,
    possibleDuplicateOf: row.possible_duplicate_of ? String(row.possible_duplicate_of) : null,
    spamFlags,
    responderLastLat: row.responder_last_lat === null ? null : Number(row.responder_last_lat),
    responderLastLng: row.responder_last_lng === null ? null : Number(row.responder_last_lng),
    responderLocationAt: row.responder_location_at ? String(row.responder_location_at) : null,
    escalatedAt: row.escalated_at ? String(row.escalated_at) : null,
    escalationCount: row.escalation_count != null ? Number(row.escalation_count) : 0,
    escalationNote: row.escalation_note ? String(row.escalation_note) : null,
    escalationDeadlineAt: row.escalation_deadline_at ? String(row.escalation_deadline_at) : null,
    createdAtClient: row.created_at_client ? String(row.created_at_client) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    auditHistory: parseAudit(row.audit_json),
  };
}

export function listRescueUnits(incidentId?: string | null): RescueUnit[] {
  const db = getDb();
  let rows: Record<string, unknown>[];
  if (incidentId && incidentId.startsWith('TRN-')) {
    rows = db
      .prepare(`SELECT * FROM rescue_units WHERE incident_id = ? ORDER BY updated_at DESC`)
      .all(incidentId) as Record<string, unknown>[];
  } else if (incidentId) {
    rows = db
      .prepare(
        `SELECT * FROM rescue_units
         WHERE (incident_id = ? OR incident_id IS NULL)
           AND (incident_id IS NULL OR incident_id NOT LIKE 'TRN-%')
         ORDER BY updated_at DESC`
      )
      .all(incidentId) as Record<string, unknown>[];
  } else {
    rows = db
      .prepare(`SELECT * FROM rescue_units WHERE (incident_id IS NULL OR incident_id NOT LIKE 'TRN-%') ORDER BY updated_at DESC`)
      .all() as Record<string, unknown>[];
  }
  return rows.map(mapRescueUnit);
}

export function createRescueUnit(input: CreateRescueUnitInput, actorName: string): RescueUnit {
  const db = getDb();
  const id = generateId('UNIT');
  const now = new Date().toISOString();
  const resourceCategory = deriveResourceCategory(input.resourceCategory, input.unitType);
  const oxygenUnitStatus =
    resourceCategory === 'oxygen_unit' ? input.oxygenUnitStatus || 'available' : input.oxygenUnitStatus ?? null;
  const hasCoords = typeof input.lastLat === 'number' && typeof input.lastLng === 'number';
  const gpsAuth = Boolean(input.gpsSharingAuthorised && hasCoords);
  db.prepare(
    `INSERT INTO rescue_units (
      id, incident_id, call_sign, resource_category, unit_type, base_district, state_name,
      status, oxygen_unit_status, gps_sharing_authorised, last_lat, last_lng, last_location_at,
      registered_by_name, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'available', ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.incidentId ?? null,
    input.callSign.trim(),
    resourceCategory,
    input.unitType,
    input.baseDistrict.trim(),
    input.stateName.trim(),
    oxygenUnitStatus,
    gpsAuth ? 1 : 0,
    gpsAuth ? input.lastLat! : null,
    gpsAuth ? input.lastLng! : null,
    gpsAuth ? now : null,
    actorName,
    now
  );
  const row = db.prepare(`SELECT * FROM rescue_units WHERE id = ?`).get(id) as Record<string, unknown>;
  return mapRescueUnit(row);
}

export function updateRescueUnitGps(
  unitId: string,
  gpsSharingAuthorised: boolean,
  lat: number | null,
  lng: number | null
): RescueUnit | null {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE rescue_units SET gps_sharing_authorised = ?, last_lat = ?, last_lng = ?, last_location_at = ?, updated_at = ? WHERE id = ?`
  ).run(
    gpsSharingAuthorised ? 1 : 0,
    gpsSharingAuthorised ? lat : null,
    gpsSharingAuthorised ? lng : null,
    gpsSharingAuthorised && lat !== null ? now : null,
    now,
    unitId
  );
  const row = db.prepare(`SELECT * FROM rescue_units WHERE id = ?`).get(unitId) as Record<string, unknown> | undefined;
  return row ? mapRescueUnit(row) : null;
}

export function updateRescueUnitStatus(
  unitId: string,
  updates: { status?: RescueUnitStatus; oxygenUnitStatus?: OxygenUnitStatus }
): RescueUnit | null {
  const db = getDb();
  const existing = db.prepare(`SELECT * FROM rescue_units WHERE id = ?`).get(unitId) as Record<string, unknown> | undefined;
  if (!existing) return null;
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE rescue_units SET status = COALESCE(?, status), oxygen_unit_status = COALESCE(?, oxygen_unit_status), updated_at = ? WHERE id = ?`
  ).run(updates.status ?? null, updates.oxygenUnitStatus ?? null, now, unitId);
  const row = db.prepare(`SELECT * FROM rescue_units WHERE id = ?`).get(unitId) as Record<string, unknown>;
  return mapRescueUnit(row);
}

export function getRescueRequestById(id: string): RescueRequest | null {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM rescue_requests WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  return row ? mapRescueRequest(row) : null;
}

export function listRescueRequestsForStaff(incidentId?: string | null): RescueRequest[] {
  const db = getDb();
  let rows: Record<string, unknown>[];
  if (incidentId && incidentId.startsWith('TRN-')) {
    rows = db
      .prepare(`SELECT * FROM rescue_requests WHERE incident_id = ? ORDER BY created_at DESC`)
      .all(incidentId) as Record<string, unknown>[];
  } else if (incidentId) {
    rows = db
      .prepare(
        `SELECT * FROM rescue_requests
         WHERE (incident_id = ? OR incident_id IS NULL)
           AND (incident_id IS NULL OR incident_id NOT LIKE 'TRN-%')
         ORDER BY created_at DESC`
      )
      .all(incidentId) as Record<string, unknown>[];
  } else {
    rows = db
      .prepare(`SELECT * FROM rescue_requests WHERE (incident_id IS NULL OR incident_id NOT LIKE 'TRN-%') ORDER BY created_at DESC`)
      .all() as Record<string, unknown>[];
  }
  return rows.map(mapRescueRequest);
}

export function createRescueRequest(
  input: CreateRescueRequestInput,
  role: UserRole,
  actorName: string
): { request: RescueRequest; claimCode: string; deduplicated: boolean } {
  const db = getDb();

  // Offline Queue Idempotency check
  if (input.clientTempId) {
    const dup = db
      .prepare(`SELECT * FROM rescue_requests WHERE client_temp_id = ?`)
      .get(input.clientTempId) as Record<string, unknown> | undefined;
    if (dup) {
      return { request: mapRescueRequest(dup), claimCode: '(Original claim code retained)', deduplicated: true };
    }
  }

  // Non-blocking duplicate-proximity & spam heuristic flagging (never reject potential real emergencies)
  let possibleDuplicateOf: string | null = null;
  const spamFlags: string[] = [];
  if (input.lat !== null && input.lng !== null) {
    const isTrainingInput = Boolean(input.incidentId && input.incidentId.startsWith('TRN-'));
    const recent = (
      isTrainingInput && input.incidentId
        ? db
            .prepare(
              `SELECT id, reference_code, lat, lng, category, created_at FROM rescue_requests
               WHERE lat IS NOT NULL AND lng IS NOT NULL AND status NOT IN ('completed','rejected')
                 AND incident_id = ?
               ORDER BY created_at DESC LIMIT 40`
            )
            .all(input.incidentId)
        : db
            .prepare(
              `SELECT id, reference_code, lat, lng, category, created_at FROM rescue_requests
               WHERE lat IS NOT NULL AND lng IS NOT NULL AND status NOT IN ('completed','rejected')
                 AND (incident_id IS NULL OR incident_id NOT LIKE 'TRN-%')
               ORDER BY created_at DESC LIMIT 40`
            )
            .all()
    ) as Array<{ id: string; reference_code: string; lat: number; lng: number; category: string; created_at: string }>;
    for (const r of recent) {
      const dLat = Math.abs(r.lat - input.lat);
      const dLng = Math.abs(r.lng - input.lng);
      const mins = (Date.now() - Date.parse(r.created_at)) / 60000;
      if (dLat < 0.002 && dLng < 0.002 && mins < 45 && r.category === input.category) {
        possibleDuplicateOf = r.reference_code;
        spamFlags.push(`Near-identical location & category within 45 min (${r.reference_code})`);
        break;
      }
    }
  }
  if ((input.clinicalNote || '').trim().length < 4 && input.zoneName.trim().length < 3) {
    spamFlags.push('Minimal location/note details — requires coordinator callback check');
  }

  const id = generateId('REQ');
  const referenceCode = `SRK-${crypto.randomInt(100000, 999999)}`;
  const claimCode = generateClaimCode();
  const now = new Date().toISOString();
  const summaryPublic = `${input.category} (${input.peopleCount} person${input.peopleCount > 1 ? 's' : ''}) near ${input.zoneName}, ${input.district}`;
  const audit: AuditEntry[] = [
    {
      id: generateId('AUD'),
      timestamp: now,
      actorRole: role,
      actorName,
      action: input.clientTempId ? 'Rescue request synced from offline queue' : 'Rescue request submitted',
      note: possibleDuplicateOf ? `Flagged possible duplicate of ${possibleDuplicateOf}` : undefined,
    },
  ];

  db.prepare(
    `INSERT INTO rescue_requests (
      id, incident_id, client_temp_id, reference_code, claim_code_hash, citizen_alias, contact_phone_masked,
      category, people_count, state_name, district, zone_name, lat, lng, location_source, urgency, status,
      clinical_summary_public, clinical_detail_staff, photo_data_url, possible_duplicate_of, spam_flags_json,
      created_at_client, created_at, updated_at, audit_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.incidentId ?? null,
    input.clientTempId ?? null,
    referenceCode,
    sha256Hex(claimCode),
    input.citizenAlias.trim() || 'Citizen Requester',
    maskPhone(input.contactPhone),
    input.category,
    Math.max(1, Math.min(200, Math.round(input.peopleCount || 1))),
    input.stateName.trim(),
    input.district.trim(),
    input.zoneName.trim(),
    input.lat,
    input.lng,
    input.locationSource,
    input.urgency,
    summaryPublic,
    input.clinicalNote.trim(),
    input.photoDataUrl ?? null,
    possibleDuplicateOf,
    JSON.stringify(spamFlags),
    input.createdAtClient ?? now,
    now,
    now,
    JSON.stringify(audit)
  );

  const row = db.prepare(`SELECT * FROM rescue_requests WHERE id = ?`).get(id) as Record<string, unknown>;
  return { request: mapRescueRequest(row), claimCode, deduplicated: false };
}

export function trackRescueRequestByCitizenCode(
  referenceCode: string,
  claimCode: string
): { request: RescueRequest; assignedUnit: RescueUnit | null } | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM rescue_requests WHERE UPPER(reference_code) = ?`)
    .get(referenceCode.trim().toUpperCase()) as (Record<string, unknown> & { claim_code_hash: string }) | undefined;
  if (!row) return null;
  if (sha256Hex(claimCode.trim().toUpperCase()) !== row.claim_code_hash) {
    return null;
  }
  const mapped = mapRescueRequest(row);
  // Strictly redact staff-only internal notes on public citizen tracker
  mapped.clinicalDetailStaff = 'Protected — visible to authorised medical/rescue staff only.';
  let assignedUnit: RescueUnit | null = null;
  if (mapped.assignedUnitId) {
    const unitRow = db
      .prepare(`SELECT * FROM rescue_units WHERE id = ?`)
      .get(mapped.assignedUnitId) as Record<string, unknown> | undefined;
    if (unitRow) {
      const unit = mapRescueUnit(unitRow);
      assignedUnit = unit.gpsSharingAuthorised
        ? unit
        : { ...unit, lastLat: null, lastLng: null, lastLocationAt: null };
    }
  }
  return { request: mapped, assignedUnit };
}

export function escalateRescueRequest(
  id: string,
  options: {
    claimCode?: string | null;
    reason?: string | null;
    allowStaff?: boolean;
  },
  role: UserRole,
  actorName: string
): { request: RescueRequest; authorized: boolean } | null {
  const db = getDb();
  const existing = db
    .prepare(`SELECT * FROM rescue_requests WHERE id = ?`)
    .get(id) as (Record<string, unknown> & { claim_code_hash: string }) | undefined;
  if (!existing) return null;

  const isTrainingReq =
    String(existing.id || '').startsWith('TRN-') ||
    String(existing.incident_id || '').startsWith('TRN-');
  const claimMatches =
    Boolean(options.claimCode?.trim()) &&
    sha256Hex(options.claimCode!.trim().toUpperCase()) === String(existing.claim_code_hash || '');

  if (!options.allowStaff && !claimMatches && !isTrainingReq) {
    return { request: mapRescueRequest(existing), authorized: false };
  }

  const now = new Date().toISOString();
  const reasonText =
    options.reason?.trim() ||
    'Critical escalation requested — situation worsening or response threshold reached';
  const audit = parseAudit(existing.audit_json);
  audit.unshift({
    id: generateId('AUD'),
    timestamp: now,
    actorRole: role,
    actorName,
    action: 'Critical assistance escalation logged (urgency set to critical)',
    note: reasonText,
  });

  db.prepare(
    `UPDATE rescue_requests SET
      urgency = 'critical',
      escalated_at = ?,
      escalation_count = COALESCE(escalation_count, 0) + 1,
      escalation_note = ?,
      updated_at = ?,
      audit_json = ?
     WHERE id = ?`
  ).run(now, reasonText, now, JSON.stringify(audit), id);

  const row = db.prepare(`SELECT * FROM rescue_requests WHERE id = ?`).get(id) as Record<string, unknown>;
  const mapped = mapRescueRequest(row);
  if (!options.allowStaff) {
    mapped.clinicalDetailStaff = 'Protected — visible to authorised medical/rescue staff only.';
  }
  return { request: mapped, authorized: true };
}

export function updateRescueRequestTransition(
  id: string,
  updates: {
    status: RequestStatus;
    rejectionReason?: string | null;
    assignedUnitId?: string | null;
    targetFacilityId?: string | null;
    targetFacilityName?: string | null;
    responderLastLat?: number | null;
    responderLastLng?: number | null;
  },
  role: UserRole,
  actorName: string
): RescueRequest | null {
  const db = getDb();
  const existing = db.prepare(`SELECT * FROM rescue_requests WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!existing) return null;
  const now = new Date().toISOString();
  const audit = parseAudit(existing.audit_json);
  audit.unshift({
    id: generateId('AUD'),
    timestamp: now,
    actorRole: role,
    actorName,
    action: `Status updated to ${updates.status.replace(/_/g, ' ')}`,
    note: updates.rejectionReason || updates.targetFacilityName || undefined,
  });

  const nextUnitId = updates.assignedUnitId !== undefined ? updates.assignedUnitId : (existing.assigned_unit_id as string | null);
  const nextFacId = updates.targetFacilityId !== undefined ? updates.targetFacilityId : (existing.target_facility_id as string | null);
  const nextFacName = updates.targetFacilityName !== undefined ? updates.targetFacilityName : (existing.target_facility_name as string | null);
  const hasRespCoords = updates.responderLastLat !== undefined && updates.responderLastLng !== undefined;

  db.prepare(
    `UPDATE rescue_requests SET
      status = ?, rejection_reason = ?, assigned_unit_id = ?, target_facility_id = ?, target_facility_name = ?,
      responder_last_lat = COALESCE(?, responder_last_lat),
      responder_last_lng = COALESCE(?, responder_last_lng),
      responder_location_at = COALESCE(?, responder_location_at),
      updated_at = ?, audit_json = ?
     WHERE id = ?`
  ).run(
    updates.status,
    updates.rejectionReason ?? (existing.rejection_reason as string | null),
    nextUnitId,
    nextFacId,
    nextFacName,
    hasRespCoords ? (updates.responderLastLat ?? null) : null,
    hasRespCoords ? (updates.responderLastLng ?? null) : null,
    hasRespCoords && updates.responderLastLat !== null ? now : null,
    now,
    JSON.stringify(audit),
    id
  );

  if (nextUnitId && ['unit_assigned', 'dispatched', 'en_route', 'on_scene', 'completed'].includes(updates.status)) {
    const unitStatus: RescueUnitStatus =
      updates.status === 'completed'
        ? 'available'
        : updates.status === 'unit_assigned' || updates.status === 'dispatched'
          ? 'assigned'
          : (updates.status as RescueUnitStatus);
    db.prepare(`UPDATE rescue_units SET status = ?, updated_at = ? WHERE id = ?`).run(unitStatus, now, nextUnitId);
  }

  const row = db.prepare(`SELECT * FROM rescue_requests WHERE id = ?`).get(id) as Record<string, unknown>;
  return mapRescueRequest(row);
}

// ---------- FamilyLink ----------

function mapFamilyCase(row: Record<string, unknown>): FamilyLinkCase {
  return {
    id: String(row.id),
    incidentId: row.incident_id ? String(row.incident_id) : null,
    clientTempId: row.client_temp_id ? String(row.client_temp_id) : null,
    trackingCode: String(row.tracking_code),
    caseType: row.case_type as FamilyLinkCase['caseType'],
    maskedSubjectRef: String(row.masked_subject_ref),
    ageBand: row.age_band as FamilyLinkCase['ageBand'],
    nonSensitiveDescriptors: String(row.non_sensitive_descriptors),
    stateName: String(row.state_name || ''),
    district: String(row.district),
    lastKnownLocation: String(row.last_known_location),
    lastKnownTime: String(row.last_known_time),
    consentLat: row.consent_lat === null || row.consent_lat === undefined ? null : Number(row.consent_lat),
    consentLng: row.consent_lng === null || row.consent_lng === undefined ? null : Number(row.consent_lng),
    photoDataUrl: row.photo_data_url ? String(row.photo_data_url) : null,
    shelterOrFacilityName: row.shelter_or_facility_name ? String(row.shelter_or_facility_name) : null,
    status: row.status as FamilyLinkStatus,
    linkedCandidateCaseId: row.linked_candidate_case_id ? String(row.linked_candidate_case_id) : null,
    candidateMatchNote: row.candidate_match_note ? String(row.candidate_match_note) : null,
    humanVerifiedBy: row.human_verified_by ? String(row.human_verified_by) : null,
    humanVerifiedAt: row.human_verified_at ? String(row.human_verified_at) : null,
    consentForNotification: Number(row.consent_for_notification) === 1,
    notificationSentAt: row.notification_sent_at ? String(row.notification_sent_at) : null,
    registeredByRole: row.registered_by_role as UserRole,
    registeredByName: String(row.registered_by_name),
    createdAtClient: row.created_at_client ? String(row.created_at_client) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    auditHistory: parseAudit(row.audit_json),
  };
}

export function listFamilyCasesForStaff(incidentId?: string | null): FamilyLinkCase[] {
  const db = getDb();
  let rows: Record<string, unknown>[];
  if (incidentId && incidentId.startsWith('TRN-')) {
    rows = db
      .prepare(`SELECT * FROM familylink_cases WHERE incident_id = ? ORDER BY created_at DESC`)
      .all(incidentId) as Record<string, unknown>[];
  } else if (incidentId) {
    rows = db
      .prepare(
        `SELECT * FROM familylink_cases
         WHERE (incident_id = ? OR incident_id IS NULL)
           AND (incident_id IS NULL OR incident_id NOT LIKE 'TRN-%')
         ORDER BY created_at DESC`
      )
      .all(incidentId) as Record<string, unknown>[];
  } else {
    rows = db
      .prepare(`SELECT * FROM familylink_cases WHERE (incident_id IS NULL OR incident_id NOT LIKE 'TRN-%') ORDER BY created_at DESC`)
      .all() as Record<string, unknown>[];
  }
  return rows.map(mapFamilyCase);
}

export function createFamilyCase(
  input: CreateFamilyLinkCaseInput,
  role: UserRole,
  actorName: string
): { familyCase: FamilyLinkCase; claimCode: string; deduplicated?: boolean } {
  const db = getDb();
  if (input.clientTempId) {
    const dup = db
      .prepare(`SELECT * FROM familylink_cases WHERE client_temp_id = ?`)
      .get(input.clientTempId) as Record<string, unknown> | undefined;
    if (dup) {
      return { familyCase: mapFamilyCase(dup), claimCode: '(Original claim code retained)', deduplicated: true };
    }
  }
  const id = generateId('FL');
  const trackingCode = `FML-${crypto.randomInt(100000, 999999)}`;
  const claimCode = generateClaimCode();
  const now = new Date().toISOString();
  const audit: AuditEntry[] = [
    {
      id: generateId('AUD'),
      timestamp: now,
      actorRole: role,
      actorName,
      action: input.clientTempId
        ? `Synced offline ${input.caseType.replace(/_/g, ' ')} record`
        : `Registered ${input.caseType.replace(/_/g, ' ')} case`,
    },
  ];
  db.prepare(
    `INSERT INTO familylink_cases (
      id, incident_id, client_temp_id, tracking_code, claim_code_hash, case_type, masked_subject_ref, age_band,
      non_sensitive_descriptors, state_name, district, last_known_location, last_known_time,
      consent_lat, consent_lng, photo_data_url, shelter_or_facility_name, status, consent_for_notification,
      registered_by_role, registered_by_name, created_at_client, created_at, updated_at, audit_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.incidentId ?? null,
    input.clientTempId ?? null,
    trackingCode,
    sha256Hex(claimCode),
    input.caseType || 'missing_person',
    input.maskedSubjectRef.trim(),
    input.ageBand || 'Adult (18-59)',
    (input.nonSensitiveDescriptors || '').trim(),
    (input.stateName || 'India').trim(),
    input.district.trim(),
    input.lastKnownLocation.trim(),
    (input.lastKnownTime || now).trim(),
    input.consentLat ?? null,
    input.consentLng ?? null,
    input.photoDataUrl ?? null,
    input.shelterOrFacilityName?.trim() || null,
    input.consentForNotification ? 1 : 0,
    role,
    actorName,
    input.createdAtClient ?? now,
    now,
    now,
    JSON.stringify(audit)
  );
  const row = db.prepare(`SELECT * FROM familylink_cases WHERE id = ?`).get(id) as Record<string, unknown>;
  return { familyCase: mapFamilyCase(row), claimCode, deduplicated: false };
}

export function trackFamilyCaseByCitizenCode(trackingCode: string, claimCode: string): FamilyLinkCase | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT * FROM familylink_cases WHERE UPPER(tracking_code) = ?`)
    .get(trackingCode.trim().toUpperCase()) as (Record<string, unknown> & { claim_code_hash: string }) | undefined;
  if (!row) return null;
  if (sha256Hex(claimCode.trim().toUpperCase()) !== row.claim_code_hash) {
    return null;
  }
  const c = mapFamilyCase(row);
  // Hide raw shelter name until human-verified match & consent notification
  if (!['verified_match', 'family_notified', 'reunified'].includes(c.status)) {
    c.shelterOrFacilityName = null;
  }
  return c;
}

export function transitionFamilyCase(
  id: string,
  updates: {
    status: FamilyLinkStatus;
    linkedCandidateCaseId?: string | null;
    candidateMatchNote?: string | null;
    markNotificationSent?: boolean;
  },
  role: UserRole,
  actorName: string
): FamilyLinkCase | null {
  const db = getDb();
  const existing = db.prepare(`SELECT * FROM familylink_cases WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  if (!existing) return null;
  const now = new Date().toISOString();
  const audit = parseAudit(existing.audit_json);
  const isVerifyAction = updates.status === 'verified_match';
  audit.unshift({
    id: generateId('AUD'),
    timestamp: now,
    actorRole: role,
    actorName,
    action: `FamilyLink status updated to ${updates.status.replace(/_/g, ' ')}`,
    note: updates.candidateMatchNote || undefined,
  });

  db.prepare(
    `UPDATE familylink_cases SET
      status = ?,
      linked_candidate_case_id = COALESCE(?, linked_candidate_case_id),
      candidate_match_note = COALESCE(?, candidate_match_note),
      human_verified_by = CASE WHEN ? = 1 THEN ? ELSE human_verified_by END,
      human_verified_at = CASE WHEN ? = 1 THEN ? ELSE human_verified_at END,
      notification_sent_at = CASE WHEN ? = 1 THEN ? ELSE notification_sent_at END,
      updated_at = ?,
      audit_json = ?
     WHERE id = ?`
  ).run(
    updates.status,
    updates.linkedCandidateCaseId ?? null,
    updates.candidateMatchNote ?? null,
    isVerifyAction ? 1 : 0,
    actorName,
    isVerifyAction ? 1 : 0,
    now,
    updates.markNotificationSent ? 1 : 0,
    now,
    now,
    JSON.stringify(audit),
    id
  );
  const row = db.prepare(`SELECT * FROM familylink_cases WHERE id = ?`).get(id) as Record<string, unknown>;
  return mapFamilyCase(row);
}

// ---------- Snapshots, Notification Logs, Top10 Acks ----------

export function saveSourceSnapshot(sourceId: string, payload: unknown, observationTimestamp: string | null) {
  const db = getDb();
  db.prepare(
    `INSERT INTO source_snapshots (source_id, payload_json, retrieved_at, observation_timestamp)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(source_id) DO UPDATE SET payload_json = excluded.payload_json, retrieved_at = excluded.retrieved_at, observation_timestamp = excluded.observation_timestamp`
  ).run(sourceId, JSON.stringify(payload), new Date().toISOString(), observationTimestamp);
}

export function loadSourceSnapshot<T>(sourceId: string): { payload: T; retrievedAt: string; observationTimestamp: string | null } | null {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM source_snapshots WHERE source_id = ?`).get(sourceId) as
    | { payload_json: string; retrieved_at: string; observation_timestamp: string | null }
    | undefined;
  if (!row) return null;
  try {
    return {
      payload: JSON.parse(row.payload_json) as T,
      retrievedAt: row.retrieved_at,
      observationTimestamp: row.observation_timestamp,
    };
  } catch {
    return null;
  }
}

export function acknowledgeTop10Item(entityId: string, actorName: string) {
  recordTop10Action(entityId, 'acknowledged', actorName);
}

export function getTop10Acks(): Record<string, { acknowledgedBy: string; acknowledgedAt: string }> {
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM top10_acks`).all() as Array<{
    entity_id: string;
    acknowledged_by: string;
    acknowledged_at: string;
  }>;
  const out: Record<string, { acknowledgedBy: string; acknowledgedAt: string }> = {};
  for (const r of rows) {
    out[r.entity_id] = { acknowledgedBy: r.acknowledged_by, acknowledgedAt: r.acknowledged_at };
  }
  return out;
}

export function recordTop10Action(
  entityId: string,
  actionState: Top10ActionState,
  actorName: string,
  assignedTeam?: string,
  escalationNote?: string
) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO top10_acks (entity_id, acknowledged_by, acknowledged_at)
     VALUES (?, ?, ?)
     ON CONFLICT(entity_id) DO UPDATE SET acknowledged_by = excluded.acknowledged_by, acknowledged_at = excluded.acknowledged_at`
  ).run(entityId, actorName, now);
  db.prepare(
    `INSERT INTO top10_actions (entity_id, action_state, assigned_team, escalation_note, actor_name, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(entity_id) DO UPDATE SET
       action_state = excluded.action_state,
       assigned_team = COALESCE(excluded.assigned_team, top10_actions.assigned_team),
       escalation_note = COALESCE(excluded.escalation_note, top10_actions.escalation_note),
       actor_name = excluded.actor_name,
       updated_at = excluded.updated_at`
  ).run(entityId, actionState, assignedTeam ?? null, escalationNote ?? null, actorName, now);
}

export function getTop10Actions(): Record<
  string,
  { actionState: Top10ActionState; assignedTeam: string | null; escalationNote: string | null; actorName: string; updatedAt: string }
> {
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM top10_actions`).all() as Array<{
    entity_id: string;
    action_state: Top10ActionState;
    assigned_team: string | null;
    escalation_note: string | null;
    actor_name: string;
    updated_at: string;
  }>;
  const out: Record<
    string,
    { actionState: Top10ActionState; assignedTeam: string | null; escalationNote: string | null; actorName: string; updatedAt: string }
  > = {};
  for (const r of rows) {
    out[r.entity_id] = {
      actionState: r.action_state || 'open',
      assignedTeam: r.assigned_team,
      escalationNote: r.escalation_note,
      actorName: r.actor_name,
      updatedAt: r.updated_at,
    };
  }
  return out;
}

// ---------- Road Disruptions ----------

function deriveRoadSeverity(
  explicit: unknown,
  verificationStatus: RoadDisruptionVerificationStatus
): RoadDisruptionSeverity {
  if (explicit === 'blocked' || explicit === 'partial' || explicit === 'caution') return explicit;
  if (verificationStatus === 'Partially disrupted') return 'partial';
  if (
    verificationStatus === 'Under verification' ||
    verificationStatus === 'Unknown' ||
    verificationStatus === 'Reported — awaiting verification'
  ) {
    return 'caution';
  }
  return 'blocked';
}

function mapRoadDisruption(row: Record<string, unknown>): RoadDisruption {
  let pathCoords: Array<{ lat: number; lng: number }> = [];
  let alternatePathCoords: Array<{ lat: number; lng: number }> = [];
  try {
    pathCoords = JSON.parse(String(row.path_json || '[]'));
  } catch {
    pathCoords = [];
  }
  try {
    alternatePathCoords = JSON.parse(String(row.alternate_path_json || '[]'));
  } catch {
    alternatePathCoords = [];
  }
  const verificationStatus = row.verification_status as RoadDisruptionVerificationStatus;
  const incidentId = row.incident_id ? String(row.incident_id) : null;
  const sourceName = String(row.source_name || '');
  return {
    id: String(row.id),
    incidentId,
    roadName: String(row.road_name),
    segmentLabel: String(row.segment_label),
    fromLocation: row.from_location ? String(row.from_location) : undefined,
    toLocation: row.to_location ? String(row.to_location) : undefined,
    districtName: String(row.district_name),
    stateName: String(row.state_name || ''),
    obstructionType: row.obstruction_type as RoadDisruption['obstructionType'],
    severity: deriveRoadSeverity(row.severity, verificationStatus),
    pathCoords,
    alternateRouteLabel: row.alternate_route_label ? String(row.alternate_route_label) : null,
    alternatePathCoords: alternatePathCoords.length >= 2 ? alternatePathCoords : undefined,
    verificationStatus,
    sourceName,
    notes: String(row.notes || ''),
    evidenceUrl: row.evidence_url ? String(row.evidence_url) : null,
    photoDataUrl: row.photo_data_url ? String(row.photo_data_url) : null,
    reportedByName: String(row.reported_by_name),
    verifiedByName: row.verified_by_name ? String(row.verified_by_name) : null,
    isSimulated:
      Boolean(incidentId && incidentId.startsWith('TRN-')) ||
      sourceName.toUpperCase().includes('SIMULATED'),
    reportedAt: String(row.reported_at),
    updatedAt: String(row.updated_at),
  };
}

function normalizeLocMatch(val?: string | null): string {
  return (val || '')
    .trim()
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/\s+/g, ' ');
}

export function listRoadDisruptions(
  incidentId?: string | null,
  scope?: { stateName?: string | null; districtName?: string | null }
): RoadDisruption[] {
  const db = getDb();
  const targetDistrict = normalizeLocMatch(scope?.districtName);
  const targetState = normalizeLocMatch(scope?.stateName);
  const isTraining = Boolean(incidentId && incidentId.startsWith('TRN-'));

  if (isTraining && incidentId) {
    const rows = db
      .prepare(`SELECT * FROM road_disruptions WHERE incident_id = ? ORDER BY updated_at DESC`)
      .all(incidentId) as Record<string, unknown>[];
    return rows.map(mapRoadDisruption);
  }

  const rows = incidentId
    ? (db
        .prepare(
          `SELECT * FROM road_disruptions
           WHERE incident_id = ? OR incident_id IS NULL
           ORDER BY updated_at DESC`
        )
        .all(incidentId) as Record<string, unknown>[])
    : (db
        .prepare(
          `SELECT * FROM road_disruptions
           WHERE (incident_id IS NULL OR incident_id NOT LIKE 'TRN-%')
           ORDER BY updated_at DESC`
        )
        .all() as Record<string, unknown>[]);

  const mapped = rows
    .map(mapRoadDisruption)
    .filter((rd) => !(rd.incidentId && rd.incidentId.startsWith('TRN-')));

  if (!targetDistrict && !targetState) {
    return mapped;
  }

  return mapped.filter((rd) => {
    if (incidentId && rd.incidentId === incidentId) return true;
    if (targetDistrict) return normalizeLocMatch(rd.districtName) === targetDistrict;
    if (targetState) return normalizeLocMatch(rd.stateName) === targetState;
    return true;
  });
}

export function getRoadDisruptionById(id: string): RoadDisruption | null {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM road_disruptions WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  return row ? mapRoadDisruption(row) : null;
}

export function createRoadDisruption(
  input: CreateRoadDisruptionInput,
  role: UserRole,
  actorName: string
): RoadDisruption {
  const db = getDb();
  const id = generateId('RD');
  const now = new Date().toISOString();
  const canConfirm = role === 'coordinator' || role === 'admin' || role === 'rescue_admin';
  const status: RoadDisruptionVerificationStatus =
    input.verificationStatus || (canConfirm ? 'Confirmed blocked' : 'Reported — awaiting verification');
  const severity = deriveRoadSeverity(input.severity, status);
  db.prepare(
    `INSERT INTO road_disruptions (
      id, incident_id, road_name, segment_label, from_location, to_location,
      district_name, state_name, obstruction_type, severity,
      path_json, alternate_route_label, alternate_path_json,
      verification_status, source_name, notes, evidence_url, photo_data_url, reported_by_name,
      verified_by_name, reported_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.incidentId ?? null,
    input.roadName.trim(),
    input.segmentLabel.trim(),
    input.fromLocation?.trim() || null,
    input.toLocation?.trim() || null,
    input.districtName.trim(),
    input.stateName.trim(),
    input.obstructionType,
    severity,
    JSON.stringify(input.pathCoords || []),
    input.alternateRouteLabel?.trim() || null,
    JSON.stringify(input.alternatePathCoords || []),
    status,
    input.sourceName?.trim() || `${actorName} (${role})`,
    input.notes?.trim() || '',
    input.evidenceUrl?.trim() || null,
    input.photoDataUrl ?? null,
    actorName,
    status === 'Confirmed blocked' && canConfirm ? actorName : null,
    now,
    now
  );
  const row = db.prepare(`SELECT * FROM road_disruptions WHERE id = ?`).get(id) as Record<string, unknown>;
  return mapRoadDisruption(row);
}

export function updateRoadDisruptionStatus(
  id: string,
  status: RoadDisruptionVerificationStatus,
  actorName: string,
  notes?: string,
  extra?: {
    severity?: RoadDisruptionSeverity;
    alternateRouteLabel?: string | null;
    alternatePathCoords?: Array<{ lat: number; lng: number }>;
  }
): RoadDisruption | null {
  const db = getDb();
  const now = new Date().toISOString();
  const nextSeverity = extra?.severity
    ? extra.severity
    : status === 'Partially disrupted'
      ? 'partial'
      : status === 'Confirmed blocked'
        ? 'blocked'
        : null;
  const hasAltLabel = extra?.alternateRouteLabel !== undefined;
  const hasAltPath = Array.isArray(extra?.alternatePathCoords);
  db.prepare(
    `UPDATE road_disruptions SET
      verification_status = ?,
      severity = COALESCE(?, severity),
      verified_by_name = CASE WHEN ? IN ('Confirmed blocked', 'Partially disrupted', 'Reopened') THEN ? ELSE verified_by_name END,
      notes = CASE WHEN ? IS NOT NULL THEN ? ELSE notes END,
      alternate_route_label = CASE WHEN ? = 1 THEN ? ELSE alternate_route_label END,
      alternate_path_json = CASE WHEN ? = 1 THEN ? ELSE alternate_path_json END,
      updated_at = ?
     WHERE id = ?`
  ).run(
    status,
    nextSeverity,
    status,
    actorName,
    notes ?? null,
    notes ?? '',
    hasAltLabel ? 1 : 0,
    extra?.alternateRouteLabel ?? null,
    hasAltPath ? 1 : 0,
    hasAltPath ? JSON.stringify(extra?.alternatePathCoords || []) : '[]',
    now,
    id
  );
  const row = db.prepare(`SELECT * FROM road_disruptions WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
  return row ? mapRoadDisruption(row) : null;
}

// ---------- Integrated CareClock -> CareGraph -> RescueTrack Coordinator Dispatch Confirmation ----------

export function confirmWorkflowDispatch(params: {
  careClockRecordId: string;
  unitId: string;
  targetFacilityId: string;
  targetFacilityName: string;
  actorRole: UserRole;
  actorName: string;
  note?: string;
}): {
  careClockRecord: CareClockRecord;
  unit: RescueUnit;
  rescueRequest: RescueRequest;
  claimCode: string;
} {
  const db = getDb();
  const ccRow = db.prepare(`SELECT * FROM careclock_records WHERE id = ?`).get(params.careClockRecordId) as
    | Record<string, unknown>
    | undefined;
  if (!ccRow) {
    throw new Error('CareClock record not found.');
  }
  const unitRow = db.prepare(`SELECT * FROM rescue_units WHERE id = ?`).get(params.unitId) as
    | Record<string, unknown>
    | undefined;
  if (!unitRow) {
    throw new Error('RescueTrack unit not found.');
  }
  const cc = mapCareClock(ccRow);

  // Create linked RescueRequest so citizen/dispatch tracking records full custody chain
  const reqResult = createRescueRequest(
    {
      incidentId: cc.incidentId,
      citizenAlias: cc.maskedPatientRef,
      category: 'Oxygen / dialysis urgent',
      peopleCount: 1,
      stateName: cc.stateName,
      district: cc.district,
      zoneName: `${cc.facilityName} -> ${params.targetFacilityName}`,
      urgency: 'critical',
      clinicalNote: `Coordinated CareClock transfer (${cc.careCategory}): ${params.note || cc.clinicianNotes}`,
      lat: null,
      lng: null,
      locationSource: 'zone_text_only',
    },
    params.actorRole,
    params.actorName
  );

  const dispatchedReq = updateRescueRequestTransition(
    reqResult.request.id,
    {
      status: 'dispatched',
      assignedUnitId: params.unitId,
      targetFacilityId: params.targetFacilityId || undefined,
      targetFacilityName: params.targetFacilityName,
    },
    params.actorRole,
    params.actorName
  )!;

  const updatedUnit = updateRescueUnitStatus(params.unitId, { status: 'dispatched' })!;
  const updatedCc = updateCareClockStatus(
    cc.id,
    'under_clinical_review',
    params.actorRole,
    params.actorName,
    `Coordinator confirmed unit dispatch to ${params.targetFacilityName} (${dispatchedReq.referenceCode})`
  )!;

  return {
    careClockRecord: updatedCc,
    unit: updatedUnit,
    rescueRequest: dispatchedReq,
    claimCode: reqResult.claimCode,
  };
}

// ---------- Hospital Staff Incoming Medical Care / Referral Requests ----------

const MEDICAL_REFERRAL_CATEGORIES = new Set<RescueRequest['category']>([
  'Medical emergency',
  'Oxygen / dialysis urgent',
  'Medicine / maternal care',
]);

function isRescueRequestInHospitalRegion(
  reqItem: RescueRequest,
  user: Pick<StaffUser, 'role' | 'organization' | 'hospitalFacilityId' | 'stateName' | 'districtName'>,
  resolvedFacilityId?: string | null
): boolean {
  if (
    resolvedFacilityId &&
    reqItem.targetFacilityId &&
    reqItem.targetFacilityId === resolvedFacilityId
  ) {
    return true;
  }
  if (
    user.hospitalFacilityId &&
    reqItem.targetFacilityId &&
    reqItem.targetFacilityId === user.hospitalFacilityId
  ) {
    return true;
  }
  if (isNationalScopeUser(user)) return true;
  const userState = normalizeScopeName(user.stateName);
  const reqState = normalizeScopeName(reqItem.stateName);
  if (userState && reqState && userState !== reqState) return false;
  const userDist = normalizeScopeName(user.districtName);
  const reqDist = normalizeScopeName(reqItem.district);
  if (!userDist || userDist === 'all' || userDist === 'all districts') {
    return Boolean(userState && reqState && userState === reqState);
  }
  if (!reqDist) return false;
  return reqDist === userDist || reqDist.includes(userDist) || userDist.includes(reqDist);
}

function resolveHospitalAckFacilityKey(params: {
  facilityId?: string | null;
  facilityName?: string | null;
  user: Pick<StaffUser, 'hospitalFacilityId' | 'organization'>;
}): string {
  return (
    params.facilityId?.trim() ||
    params.user.hospitalFacilityId?.trim() ||
    params.facilityName?.trim() ||
    params.user.organization?.trim() ||
    'HOSP-DEFAULT'
  );
}

export function listHospitalIncomingReferrals(params: {
  incidentId?: string | null;
  isDemo: boolean;
  facilityId?: string | null;
  facilityName?: string | null;
  user: Pick<StaffUser, 'role' | 'organization' | 'hospitalFacilityId' | 'stateName' | 'districtName'>;
}): HospitalIncomingReferral[] {
  const db = getDb();
  if (params.isDemo && (!params.incidentId || !params.incidentId.startsWith('TRN-'))) {
    return [];
  }

  const scopedRequests = listRescueRequestsForStaff(params.isDemo ? params.incidentId : null).filter((r) => {
    if (params.isDemo) {
      if (r.incidentId !== params.incidentId) return false;
    } else {
      if (r.incidentId && r.incidentId.startsWith('TRN-')) return false;
    }
    if (r.status === 'rejected') return false;
    if (!MEDICAL_REFERRAL_CATEGORIES.has(r.category)) return false;
    if (params.user.role === 'hospital_staff' && !params.isDemo) {
      return isRescueRequestInHospitalRegion(r, params.user, params.facilityId);
    }
    return isRescueRequestInHospitalRegion(r, params.user, params.facilityId);
  });

  if (scopedRequests.length === 0) return [];

  const facilityKey = resolveHospitalAckFacilityKey(params);
  const ackRows = db
    .prepare(`SELECT * FROM hospital_referral_acks WHERE facility_id = ?`)
    .all(facilityKey) as Array<{
      rescue_request_id: string;
      careclock_record_id: string;
      acknowledged_by_name: string;
      acknowledged_at: string;
    }>;
  const ackMap = new Map(ackRows.map((a) => [a.rescue_request_id, a]));

  return scopedRequests.slice(0, 20).map((r) => {
    const ack = ackMap.get(r.id);
    return {
      requestId: r.id,
      referenceCode: r.referenceCode,
      incidentId: r.incidentId ?? null,
      category: r.category,
      urgency: r.urgency,
      status: r.status,
      zoneName: r.zoneName,
      district: r.district,
      stateName: r.stateName,
      peopleCount: r.peopleCount,
      targetFacilityId: r.targetFacilityId ?? null,
      targetFacilityName: r.targetFacilityName ?? null,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      acknowledged: Boolean(ack),
      acknowledgedAt: ack?.acknowledged_at ?? null,
      acknowledgedByName: ack?.acknowledged_by_name ?? null,
      linkedCareClockId: ack?.careclock_record_id ?? null,
    };
  });
}

export function acknowledgeHospitalReferral(params: {
  requestId: string;
  isDemo: boolean;
  user: StaffUser;
  facilityId?: string | null;
  facilityName?: string | null;
}): {
  referral: HospitalIncomingReferral;
  careClockRecord: CareClockRecord;
  alreadyAcknowledged: boolean;
} {
  const db = getDb();
  const rescueReq = getRescueRequestById(params.requestId);
  if (!rescueReq) {
    throw new Error('Rescue referral request not found.');
  }
  const isTrnReq = Boolean(rescueReq.incidentId && rescueReq.incidentId.startsWith('TRN-'));
  if (params.isDemo && !isTrnReq) {
    throw new Error('Demo Hospital Staff session cannot acknowledge live citizen requests.');
  }
  if (!params.isDemo && isTrnReq) {
    throw new Error('Live hospital accounts cannot acknowledge isolated training requests.');
  }
  if (!MEDICAL_REFERRAL_CATEGORIES.has(rescueReq.category)) {
    throw new Error('Only medical, oxygen/dialysis, or maternal RescueTrack requests can be added to CareClock.');
  }
  if (
    params.user.role === 'hospital_staff' &&
    !params.isDemo &&
    !isRescueRequestInHospitalRegion(rescueReq, params.user, params.facilityId)
  ) {
    throw new Error('Access denied: referral request is outside your hospital region.');
  }

  const facilityKey = resolveHospitalAckFacilityKey(params);
  const resolvedFacilityName = params.facilityName?.trim() || params.user.organization;

  const existingAck = db
    .prepare(`SELECT * FROM hospital_referral_acks WHERE rescue_request_id = ? AND facility_id = ?`)
    .get(rescueReq.id, facilityKey) as
    | {
        careclock_record_id: string;
        acknowledged_by_name: string;
        acknowledged_at: string;
      }
    | undefined;

  if (existingAck) {
    const existingCc = getCareClockRecordById(existingAck.careclock_record_id);
    if (existingCc) {
      return {
        referral: {
          requestId: rescueReq.id,
          referenceCode: rescueReq.referenceCode,
          incidentId: rescueReq.incidentId ?? null,
          category: rescueReq.category,
          urgency: rescueReq.urgency,
          status: rescueReq.status,
          zoneName: rescueReq.zoneName,
          district: rescueReq.district,
          stateName: rescueReq.stateName,
          peopleCount: rescueReq.peopleCount,
          targetFacilityId: rescueReq.targetFacilityId ?? null,
          targetFacilityName: rescueReq.targetFacilityName ?? null,
          createdAt: rescueReq.createdAt,
          updatedAt: rescueReq.updatedAt,
          acknowledged: true,
          acknowledgedAt: existingAck.acknowledged_at,
          acknowledgedByName: existingAck.acknowledged_by_name,
          linkedCareClockId: existingCc.id,
        },
        careClockRecord: existingCc,
        alreadyAcknowledged: true,
      };
    }
  }

  const careCategory: CareClockRecord['careCategory'] =
    rescueReq.category === 'Oxygen / dialysis urgent'
      ? 'Oxygen dependency'
      : rescueReq.category === 'Medicine / maternal care'
        ? 'Maternal & prenatal care'
        : 'Post-op / Critical follow-up';

  const priority: CareClockRecord['priority'] =
    rescueReq.urgency === 'critical' || rescueReq.urgency === 'high'
      ? 'critical'
      : rescueReq.urgency === 'moderate'
        ? 'urgent'
        : 'standard';

  const windowHours = priority === 'critical' ? 2 : priority === 'urgent' ? 4 : 8;
  const dueAt = new Date(Date.now() + windowHours * 3_600_000).toISOString();
  const supplyDependency =
    rescueReq.category === 'Oxygen / dialysis urgent'
      ? 'Oxygen / Dialysis Receiving Readiness'
      : rescueReq.category === 'Medicine / maternal care'
        ? 'Maternal & Emergency Pharmacy Readiness'
        : 'Emergency Stabilization Bed';

  const now = new Date().toISOString();
  const ccRecord = createCareClockRecord(
    {
      incidentId: rescueReq.incidentId ?? null,
      maskedPatientRef: rescueReq.referenceCode,
      facilityId: facilityKey,
      facilityName: resolvedFacilityName,
      stateName: rescueReq.stateName || params.user.stateName,
      district: rescueReq.district || params.user.districtName,
      careCategory,
      priority,
      dueAt,
      supplyDependency,
      clinicianNotes: `Hospital intake acknowledged from RescueTrack ${rescueReq.referenceCode} (${rescueReq.category}) in ${rescueReq.zoneName}, ${rescueReq.district}. Clinical triage upon arrival.`,
      assignedClinician: params.user.fullName,
    },
    params.user.role,
    params.user.fullName
  );

  db.prepare(
    `INSERT INTO hospital_referral_acks (
      id, incident_id, rescue_request_id, facility_id, facility_name,
      careclock_record_id, acknowledged_by_user_id, acknowledged_by_name, acknowledged_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    generateId('HRA'),
    rescueReq.incidentId ?? null,
    rescueReq.id,
    facilityKey,
    resolvedFacilityName,
    ccRecord.id,
    params.user.id,
    params.user.fullName,
    now
  );

  return {
    referral: {
      requestId: rescueReq.id,
      referenceCode: rescueReq.referenceCode,
      incidentId: rescueReq.incidentId ?? null,
      category: rescueReq.category,
      urgency: rescueReq.urgency,
      status: rescueReq.status,
      zoneName: rescueReq.zoneName,
      district: rescueReq.district,
      stateName: rescueReq.stateName,
      peopleCount: rescueReq.peopleCount,
      targetFacilityId: rescueReq.targetFacilityId ?? null,
      targetFacilityName: rescueReq.targetFacilityName ?? null,
      createdAt: rescueReq.createdAt,
      updatedAt: rescueReq.updatedAt,
      acknowledged: true,
      acknowledgedAt: now,
      acknowledgedByName: params.user.fullName,
      linkedCareClockId: ccRecord.id,
    },
    careClockRecord: ccRecord,
    alreadyAcknowledged: false,
  };
}

export function insertNotificationLog(entry: {
  channel: 'sms' | 'whatsapp';
  recipientMasked: string;
  templateType: string;
  status: 'sent' | 'not_connected' | 'failed';
  messagePreview: string;
}) {
  const db = getDb();
  db.prepare(
    `INSERT INTO notification_logs (id, channel, recipient_masked, template_type, status, message_preview, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    generateId('NTF'),
    entry.channel,
    entry.recipientMasked,
    entry.templateType,
    entry.status,
    entry.messagePreview,
    new Date().toISOString()
  );
}

export function listNotificationLogs(limit = 20) {
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM notification_logs ORDER BY created_at DESC LIMIT ?`).all(limit) as Array<{
    id: string;
    channel: 'sms' | 'whatsapp';
    recipient_masked: string;
    template_type: string;
    status: 'sent' | 'not_connected' | 'failed';
    message_preview: string;
    created_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    channel: r.channel,
    recipientMasked: r.recipient_masked,
    templateType: r.template_type,
    status: r.status,
    messagePreview: r.message_preview,
    createdAt: r.created_at,
  }));
}

export function getEntityIncidentId(
  table:
    | 'operational_facilities'
    | 'facility_dependencies'
    | 'careclock_records'
    | 'road_disruptions'
    | 'rescue_units'
    | 'rescue_requests'
    | 'familylink_cases',
  id: string
): string | null | undefined {
  const db = getDb();
  const row = db.prepare(`SELECT incident_id FROM ${table} WHERE id = ?`).get(id) as
    | { incident_id: string | null }
    | undefined;
  if (!row) return undefined;
  return row.incident_id;
}

export function clearTrainingData() {
  const db = getDb();
  revokeAllDemoSessions();
  const cleanupPriorityTables = [
    `DELETE FROM top10_acks WHERE entity_id IN (
      SELECT id FROM road_disruptions WHERE incident_id LIKE 'TRN-%'
      UNION SELECT id FROM facility_dependencies WHERE incident_id LIKE 'TRN-%'
      UNION SELECT 'ALR-' || id FROM careclock_records WHERE incident_id LIKE 'TRN-%'
      UNION SELECT id FROM rescue_requests WHERE incident_id LIKE 'TRN-%'
      UNION SELECT id FROM familylink_cases WHERE incident_id LIKE 'TRN-%'
    )`,
    `DELETE FROM top10_actions WHERE entity_id IN (
      SELECT id FROM road_disruptions WHERE incident_id LIKE 'TRN-%'
      UNION SELECT id FROM facility_dependencies WHERE incident_id LIKE 'TRN-%'
      UNION SELECT 'ALR-' || id FROM careclock_records WHERE incident_id LIKE 'TRN-%'
      UNION SELECT id FROM rescue_requests WHERE incident_id LIKE 'TRN-%'
      UNION SELECT id FROM familylink_cases WHERE incident_id LIKE 'TRN-%'
    )`,
  ];
  for (const sql of cleanupPriorityTables) {
    db.prepare(sql).run();
  }

  const statements: Array<[string, SQLInputValue[]]> = [
    [`DELETE FROM hospital_referral_acks WHERE incident_id LIKE 'TRN-%' OR rescue_request_id IN (SELECT id FROM rescue_requests WHERE incident_id LIKE 'TRN-%')`, []],
    [`DELETE FROM road_disruptions WHERE incident_id LIKE 'TRN-%'`, []],
    [`DELETE FROM facility_dependencies WHERE incident_id LIKE 'TRN-%'`, []],
    [`DELETE FROM careclock_records WHERE incident_id LIKE 'TRN-%'`, []],
    [`DELETE FROM rescue_requests WHERE incident_id LIKE 'TRN-%'`, []],
    [`DELETE FROM rescue_units WHERE incident_id LIKE 'TRN-%'`, []],
    [`DELETE FROM familylink_cases WHERE incident_id LIKE 'TRN-%'`, []],
    [`DELETE FROM operational_facilities WHERE incident_id LIKE 'TRN-%'`, []],
    [`DELETE FROM incidents WHERE is_training = 1`, []],
  ];
  for (const [sql, params] of statements) {
    db.prepare(sql).run(...params);
  }
}
