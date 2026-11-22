import { describe, it, expect } from 'vitest';
import {
  isBloodCompatible,
  getCompatibilityScore,
  getCompatibleDonorGroups,
} from '../../src/server/modules/matching/compatibilityMatrix';
import { BloodGroup } from '../../src/shared/schemas/request';

describe('Blood Compatibility Matrix', () => {
  it('correctly handles O- as universal red blood cell donor', () => {
    const allGroups: BloodGroup[] = ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];
    for (const recipient of allGroups) {
      expect(isBloodCompatible(recipient, 'O-')).toBe(true);
      expect(getCompatibleDonorGroups(recipient)).toContain('O-');
    }
  });

  it('correctly restricts O- recipient to receive only from O-', () => {
    expect(getCompatibleDonorGroups('O-')).toEqual(['O-']);
    expect(isBloodCompatible('O-', 'O+')).toBe(false);
    expect(isBloodCompatible('O-', 'A+')).toBe(false);
    expect(isBloodCompatible('O-', 'AB+')).toBe(false);
  });

  it('correctly allows AB+ as universal recipient', () => {
    const allGroups: BloodGroup[] = ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];
    for (const donor of allGroups) {
      expect(isBloodCompatible('AB+', donor)).toBe(true);
    }
    expect(getCompatibleDonorGroups('AB+').length).toBe(8);
  });

  it('returns exact match score 1.0 and compatible score 0.85', () => {
    expect(getCompatibilityScore('A+', 'A+')).toBe(1.0);
    expect(getCompatibilityScore('A+', 'O+')).toBe(0.85);
    expect(getCompatibilityScore('A+', 'O-')).toBe(0.85);
    expect(getCompatibilityScore('A+', 'B+')).toBe(0.0);
  });

  it('verifies all 64 blood group combinations match expected matrix', () => {
    const allGroups: BloodGroup[] = ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];
    let compatibleCount = 0;
    for (const r of allGroups) {
      for (const d of allGroups) {
        if (isBloodCompatible(r, d)) {
          compatibleCount++;
        }
      }
    }
    // O-(1) + O+(2) + A-(2) + A+(4) + B-(2) + B+(4) + AB-(4) + AB+(8) = 27 valid pairs
    expect(compatibleCount).toBe(27);
  });
});
