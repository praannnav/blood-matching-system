export interface CompletedDonationRecord {
  donationDate: Date;
  status: string; // 'COMPLETED'
}

/**
 * Calculates next eligible donation date based on configurable cooldown months (default 6).
 */
export function calculateNextEligibleDate(lastDonationDate: Date, cooldownMonths = 6): Date {
  const next = new Date(lastDonationDate.getTime());
  next.setMonth(next.getMonth() + cooldownMonths);
  return next;
}

/**
 * Checks if a donor is eligible to donate on a given request date by examining all completed donations.
 * @param donations List of past donation records for this donor
 * @param requestDate The date of the emergency request
 * @param cooldownMonths Configurable project rule cooldown (default 6 months)
 */
export function isDonorEligible(
  donations: CompletedDonationRecord[],
  requestDate: Date = new Date(),
  cooldownMonths = 6
): { isEligible: boolean; nextEligibleDate?: Date; lastDonationDate?: Date } {
  const completed = donations
    .filter(d => d.status === 'COMPLETED')
    .sort((a, b) => b.donationDate.getTime() - a.donationDate.getTime());

  if (completed.length === 0) {
    return { isEligible: true };
  }

  const latest = completed[0];
  const nextEligible = calculateNextEligibleDate(latest.donationDate, cooldownMonths);

  if (requestDate.getTime() < nextEligible.getTime()) {
    return {
      isEligible: false,
      nextEligibleDate: nextEligible,
      lastDonationDate: latest.donationDate,
    };
  }

  return {
    isEligible: true,
    nextEligibleDate: nextEligible,
    lastDonationDate: latest.donationDate,
  };
}
