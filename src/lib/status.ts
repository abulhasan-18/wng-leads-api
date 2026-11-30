import { LeadStatus } from "./types";

/**
 * Allowed status transitions for a real estate lead lifecycle.
 * - `new` must be contacted or qualified before `closed_won` (can be `closed_lost` if spam/unresponsive).
 * - `closed_won` is terminal.
 * - `closed_lost` can be re-engaged back to `contacted`.
 */
export const VALID_STATUS_TRANSITIONS: Record<LeadStatus, readonly LeadStatus[]> = {
  new: ["contacted", "qualified", "closed_lost"],
  contacted: ["qualified", "closed_won", "closed_lost"],
  qualified: ["closed_won", "closed_lost"],
  closed_won: [],
  closed_lost: ["contacted"],
};

export function validateStatusTransition(
  current: LeadStatus,
  next: LeadStatus
): { allowed: true } | { allowed: false; allowedTargets: readonly LeadStatus[] } {
  if (current === next) {
    return { allowed: true };
  }

  const allowedTargets = VALID_STATUS_TRANSITIONS[current];
  if (allowedTargets.includes(next)) {
    return { allowed: true };
  }

  return { allowed: false, allowedTargets };
}
