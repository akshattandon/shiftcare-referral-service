import { EspoCRMLeadRequest, ShiftCareReferralPayload } from '../contracts';

/**
 * Maps a ShiftCareReferralPayload to an EspoCRM Lead request body.
 *
 * Mapping rules (from architecture spec):
 *   participantFirstName/LastName  -> firstName / lastName
 *   sender email                   -> emailAddress
 *   ndisNumber                     -> accountName (or "(not provided)")
 *   categories (joined)            -> description (EspoCRM industry enum rejects free-text NDIS categories)
 *   supportType                    -> description (EspoCRM source enum is fixed to 'Other')
 *   sum(budgetLineItems.amount)    -> opportunityAmount (string)
 *   plan dates + notes + breakdown -> description
 */
export function mapReferralToLead(payload: ShiftCareReferralPayload): EspoCRMLeadRequest {
  const { referral, emailMetadata } = payload;

  // ── Budget total ───────────────────────────────────────────────────────
  const totalBudget = referral.budgetLineItems.reduce(
    (sum, item) => sum + (typeof item.amount === 'number' ? item.amount : 0),
    0,
  );

  // ── Plan dates text ────────────────────────────────────────────────────
  const planDatesText =
    referral.planStartDate && referral.planEndDate
      ? `Plan dates - ${referral.planStartDate} to ${referral.planEndDate}`
      : referral.planStartDate
        ? `Plan start - ${referral.planStartDate}`
        : 'Plan dates not specified';

  // ── Description ────────────────────────────────────────────────────────
  const descriptionParts: string[] = [planDatesText];

  if (referral.supportType) {
    descriptionParts.push(`Support type: ${referral.supportType}`);
  }

  if (referral.categories.length > 0) {
    descriptionParts.push(`NDIS categories: ${referral.categories.join(', ')}`);
  }

  if (referral.notes) {
    descriptionParts.push(`Notes: ${referral.notes}`);
  }

  if (referral.budgetLineItems.length > 0) {
    descriptionParts.push('Budget breakdown:');
    for (const item of referral.budgetLineItems) {
      const desc = item.description ? ` (${item.description})` : '';
      descriptionParts.push(`  - ${item.category}: $${item.amount}${desc}`);
    }
  }

  return {
    firstName: referral.participantFirstName,
    lastName: referral.participantLastName,
    emailAddress: emailMetadata.sender,
    status: 'New',
    accountName: referral.ndisNumber ?? '(not provided)',
    source: 'Other',
    opportunityAmount: String(totalBudget),
    description: descriptionParts.join('\n'),
  };
}
