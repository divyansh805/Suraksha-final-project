import type { RoleProfile, UserRole } from '../types/suraksha';

export const ROLE_PROFILES: Record<UserRole, RoleProfile> = {
  citizen: {
    role: 'citizen',
    label: 'Citizen / Public User',
    shortLabel: 'Citizen',
    defaultDisplayName: 'Citizen User',
    organization: 'Public Emergency Access',
    clearanceSummary:
      'Access local official disaster alerts, nearby hospitals, verified road conditions, emergency rescue requests, and FamilyLink tracking.',
    capabilities: [
      'View verified facility capacity & road disruptions',
      'Submit RescueTrack emergency assistance requests',
      'Register & track FamilyLink safety/missing cases',
    ],
    privacyBoundary:
      'Public views exclude private patient clinical details, responder personal contacts, and unverified internal staff logs.',
  },
  hospital_staff: {
    role: 'hospital_staff',
    label: 'Hospital Staff (CareClock)',
    shortLabel: 'Hospital Staff',
    defaultDisplayName: 'Hospital CareClock Desk',
    organization: 'Authorised Hospital / CHC',
    clearanceSummary:
      'Access restricted strictly to your authorised hospital CareClock queue, bed readiness, and treatment continuity alerts.',
    capabilities: [
      'Manage hospital CareClock dialysis, oxygen, and cold-chain patients',
      'Update live ICU, oxygen, and dialysis availability',
      'Acknowledge incoming RescueTrack hospital referrals',
    ],
    privacyBoundary:
      'Locked strictly to the assigned hospital facility; cannot view other facilities or modify regional rescue dispatch.',
  },
  hospital_incharge: {
    role: 'hospital_incharge',
    label: 'Hospital Emergency In-charge',
    shortLabel: 'Hospital In-charge',
    defaultDisplayName: 'Hospital Emergency In-charge',
    organization: 'Hospital Incident Desk',
    clearanceSummary:
      'Verify hospital operational readiness, log utility dependencies, manage CareClock schedules, and confirm patient transfers.',
    capabilities: [
      'Verify facility readiness & import facility capacity sheets',
      'Manage facility oxygen/power/access dependencies',
      'Confirm CareClock clinical escalations & referrals',
    ],
    privacyBoundary:
      'Clinical authority scoped to hospital readiness and continuity coordination.',
  },
  rescue_admin: {
    role: 'rescue_admin',
    label: 'Rescue Admin (Command Center)',
    shortLabel: 'Rescue Admin',
    defaultDisplayName: 'Regional Rescue Admin',
    organization: 'District / State Rescue Command',
    clearanceSummary:
      'Verify regional road blockages, review alternate medical corridors, and dispatch RescueTrack response units.',
    capabilities: [
      'Verify & update regional road disruptions and alternate corridors',
      'Triage incoming RescueTrack requests & dispatch units',
      'Monitor active unit GPS telemetry & hospital referrals',
    ],
    privacyBoundary:
      'Scoped strictly to the assigned state/district command region.',
  },
  coordinator: {
    role: 'coordinator',
    label: 'District / Hospital Coordinator',
    shortLabel: 'Coordinator',
    defaultDisplayName: 'District EOC Coordinator',
    organization: 'District Disaster Management Authority (DDMA)',
    clearanceSummary:
      'Full district coordination across CareGraph, CareClock, RescueTrack dispatch, road verification, and FamilyLink human verification.',
    capabilities: [
      'Coordinate multi-hospital dependencies & Top 10 priority actions',
      'Approve staff requests & dispatch rescue units',
      'Perform human verification for FamilyLink reunification',
    ],
    privacyBoundary:
      'Staff-only clinical and family reunification details remain masked from public endpoints.',
  },
  responder: {
    role: 'responder',
    label: 'Field Medical Responder',
    shortLabel: 'Responder',
    defaultDisplayName: 'Field Response Unit',
    organization: '108 / NDRF / SDRF Medical Unit',
    clearanceSummary:
      'Update rescue unit GPS coordinates, advance dispatch milestones, and report verified field road conditions.',
    capabilities: [
      'Share live unit GPS location & status transitions',
      'Update on-scene rescue & patient handover progress',
      'Report field road obstructions',
    ],
    privacyBoundary:
      'Restricted to assigned dispatch operations and field telemetry.',
  },
  admin: {
    role: 'admin',
    label: 'System Administrator',
    shortLabel: 'System Admin',
    defaultDisplayName: 'SURAKSHA Administrator',
    organization: 'SURAKSHA Governance',
    clearanceSummary:
      'Full platform governance: staff account activation, dataset verification, training sandbox management, and SQLite database backups.',
    capabilities: [
      'Activate or suspend staff accounts and assign roles',
      'Full operational access across all SURAKSHA modules',
      'Download verified SQLite operational backups',
    ],
    privacyBoundary:
      'All administrative and clinical actions are recorded in the immutable audit log.',
  },
};
