import { describe, it, expect } from 'vitest';
import { shiftCareReferralPayloadSchema } from '../src/contracts/referral';

const validPayload = {
  emailMetadata: {
    messageId: 'msg-002',
    subject: 'TEST POC Referral - John Doe',
    sender: 'coordinator@provider.com.au',
    receivedAt: '2026-04-15T09:15:00.000Z',
  },
  attachment: {
    filename: 'Referral-JohnDoe.pdf',
    index: 0,
    sizeBytes: 32100,
    contentType: 'application/pdf' as const,
  },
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
    ],
    notes: 'Participant prefers morning visits',
  },
  processing: {
    idempotencyKey: 'msg-002_0',
    extractionConfidence: 'high' as const,
    exceptions: [],
    validationErrors: [],
    status: 'READY' as const,
  },
};

describe('shiftCareReferralPayloadSchema', () => {
  it('accepts a valid referral payload', () => {
    const result = shiftCareReferralPayloadSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  it('accepts null optional fields', () => {
    const payload = {
      ...validPayload,
      referral: {
        ...validPayload.referral,
        ndisNumber: null,
        planStartDate: null,
        planEndDate: null,
        supportType: null,
        notes: null,
        categories: [],
        budgetLineItems: [],
      },
    };
    const result = shiftCareReferralPayloadSchema.safeParse(payload);
    expect(result.success).toBe(true);
  });

  it('rejects empty participantFirstName', () => {
    const payload = {
      ...validPayload,
      referral: { ...validPayload.referral, participantFirstName: '' },
    };
    const result = shiftCareReferralPayloadSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it('rejects plan date in wrong format', () => {
    const payload = {
      ...validPayload,
      referral: { ...validPayload.referral, planStartDate: '15/04/2026' },
    };
    const result = shiftCareReferralPayloadSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it('rejects negative budget amount', () => {
    const payload = {
      ...validPayload,
      referral: {
        ...validPayload.referral,
        budgetLineItems: [{ category: 'Daily Activities', amount: -100 }],
      },
    };
    const result = shiftCareReferralPayloadSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });

  it('rejects unknown exception type', () => {
    const payload = {
      ...validPayload,
      processing: {
        ...validPayload.processing,
        exceptions: [{ type: 'BAD_TYPE', message: 'test' }],
      },
    };
    const result = shiftCareReferralPayloadSchema.safeParse(payload);
    expect(result.success).toBe(false);
  });
});
