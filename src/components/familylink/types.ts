import type { FamilyLinkStatus } from '../../types/suraksha';

export type FamilyUiStatus =
  | 'Draft'
  | 'Submitted'
  | 'Verification Pending'
  | 'Match Found — Awaiting Verification'
  | 'Verified'
  | 'Resolved'
  | 'Closed';

export function mapFamilyStatusToUi(status: FamilyLinkStatus): FamilyUiStatus {
  if (status === 'submitted') return 'Submitted';
  if (status === 'under_review') return 'Verification Pending';
  if (status === 'candidate_matched' || status === 'human_verification_pending') {
    return 'Match Found — Awaiting Verification';
  }
  if (status === 'verified_match' || status === 'family_notified') return 'Verified';
  if (status === 'reunified') return 'Resolved';
  return 'Closed';
}

export function getWorkflowStepForStatus(status: FamilyLinkStatus): number {
  if (status === 'submitted') return 1;
  if (status === 'under_review') return 2;
  if (status === 'candidate_matched' || status === 'human_verification_pending') return 3;
  if (status === 'verified_match' || status === 'family_notified' || status === 'reunified' || status === 'closed') {
    return 4;
  }
  return 1;
}
