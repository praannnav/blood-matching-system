import { BloodGroup } from '../../../shared/schemas/request';

/**
 * Maps the recipient blood group to an array of compatible donor blood groups (for red cells / whole blood)
 */
export const COMPATIBLE_DONORS_MAP: Record<BloodGroup, BloodGroup[]> = {
  'O-':  ['O-'],
  'O+':  ['O-', 'O+'],
  'A-':  ['O-', 'A-'],
  'A+':  ['O-', 'O+', 'A-', 'A+'],
  'B-':  ['O-', 'B-'],
  'B+':  ['O-', 'O+', 'B-', 'B+'],
  'AB-': ['O-', 'A-', 'B-', 'AB-'],
  'AB+': ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'],
};

export function isBloodCompatible(recipientGroup: BloodGroup, donorGroup: BloodGroup): boolean {
  const allowed = COMPATIBLE_DONORS_MAP[recipientGroup];
  return allowed ? allowed.includes(donorGroup) : false;
}

export function getCompatibilityScore(recipientGroup: BloodGroup, donorGroup: BloodGroup): number {
  if (recipientGroup === donorGroup) {
    return 1.0; // exact match preferred
  }
  if (isBloodCompatible(recipientGroup, donorGroup)) {
    return 0.85; // compatible alternative
  }
  return 0.0; // incompatible
}

export function getCompatibleDonorGroups(recipientGroup: BloodGroup): BloodGroup[] {
  return COMPATIBLE_DONORS_MAP[recipientGroup] || [];
}
