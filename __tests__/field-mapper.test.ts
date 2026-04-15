import { describe, it, expect } from 'vitest';
import { ShiftCareReferralPayload } from '../src/contracts';
import { mapReferralToLead } from '../src/services/field-mapper';

const basePayload: ShiftCareReferralPayload = {
  emailMetadata: {
    messageId: 'msg-002',
    subject: 'TEST POC Referral',
    sender: 'coordinator@provider.com.au',
    receivedAt: '2026-04-15T09:00:00.000Z',
  },
  attachment: { filename: 'ref.pdf', index: 0, sizeBytes: 20000, contentType: 'application/pdf' },
  referral: {
    participantFirstName: 'John',
    participantLastName: 'Doe',
    ndisNumber: '431234567',
    planStartDate: '2026-04-15',
    planEndDate: '2026-04-25',
    supportType: 'Core Supports',
    categories: ['Daily Activities', 'Community Participation'],
    budgetLineItems: [
      { category: 'Daily Activities', amount: 350, description: 'Morning support' },
      { category: 'Community', amount: 150 },
    ],
    notes: 'Prefers morning visits',
  },
  processing: {
    idempotencyKey: 'msg-002_0',
    extractionConfidence: 'high',
    exceptions: [],
    validationErrors: [],
    status: 'READY',
  },
};

describe('mapReferralToLead', () => {
  it('maps all fields correctly', () => {
    const lead = mapReferralToLead(basePayload);
    expect(lead.firstName).toBe('John');
    expect(lead.lastName).toBe('Doe');
    expect(lead.emailAddress).toBe('coordinator@provider.com.au');
    expect(lead.status).toBe('New');
    expect(lead.accountName).toBe('431234567');
    expect(lead.source).toBe('Other');
    expect(lead.opportunityAmount).toBe('500');
  });

  it('includes plan dates in description', () => {
    const lead = mapReferralToLead(basePayload);
    expect(lead.description).toContain('Plan dates - 2026-04-15 to 2026-04-25');
  });

  it('includes notes in description', () => {
    const lead = mapReferralToLead(basePayload);
    expect(lead.description).toContain('Prefers morning visits');
  });

  it('includes budget breakdown in description', () => {
    const lead = mapReferralToLead(basePayload);
    expect(lead.description).toContain('Daily Activities: $350');
  });

  it('uses "(not provided)" when NDIS number is null', () => {
    const payload = { ...basePayload, referral: { ...basePayload.referral, ndisNumber: null } };
    const lead = mapReferralToLead(payload);
    expect(lead.accountName).toBe('(not provided)');
  });

  it('always uses "Other" as source regardless of supportType', () => {
    const lead = mapReferralToLead(basePayload);
    expect(lead.source).toBe('Other');
  });

  it('includes supportType in description when present', () => {
    const lead = mapReferralToLead(basePayload);
    expect(lead.description).toContain('Support type: Core Supports');
  });

  it('omits supportType line from description when null', () => {
    const payload = { ...basePayload, referral: { ...basePayload.referral, supportType: null } };
    const lead = mapReferralToLead(payload);
    expect(lead.description).not.toContain('Support type:');
    expect(lead.source).toBe('Other');
  });

  it('includes NDIS categories in description when present', () => {
    const lead = mapReferralToLead(basePayload);
    expect(lead.description).toContain('NDIS categories: Daily Activities, Community Participation');
  });

  it('omits NDIS categories line from description when empty', () => {
    const payload = { ...basePayload, referral: { ...basePayload.referral, categories: [] } };
    const lead = mapReferralToLead(payload);
    expect(lead.description).not.toContain('NDIS categories:');
  });

  it('sums budget items correctly', () => {
    const payload = {
      ...basePayload,
      referral: {
        ...basePayload.referral,
        budgetLineItems: [
          { category: 'A', amount: 100 },
          { category: 'B', amount: 200 },
          { category: 'C', amount: 50 },
        ],
      },
    };
    const lead = mapReferralToLead(payload);
    expect(lead.opportunityAmount).toBe('350');
  });

  it('uses only start date when end date is missing', () => {
    const payload = { ...basePayload, referral: { ...basePayload.referral, planEndDate: null } };
    const lead = mapReferralToLead(payload);
    expect(lead.description).toContain('Plan start - 2026-04-15');
  });

  it('shows "Plan dates not specified" when both dates are null', () => {
    const payload = {
      ...basePayload,
      referral: { ...basePayload.referral, planStartDate: null, planEndDate: null },
    };
    const lead = mapReferralToLead(payload);
    expect(lead.description).toContain('Plan dates not specified');
  });
});
