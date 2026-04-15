import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import * as espocrmClient from '../src/services/espocrm-client';
import * as idempotencyStore from '../src/utils/idempotency-store';
import referralsRouter from '../src/routes/referrals';

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/referrals', referralsRouter);
  return app;
}

const validPayload = {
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
    categories: ['Daily Activities'],
    budgetLineItems: [{ category: 'Daily Activities', amount: 350 }],
    notes: null,
  },
  processing: {
    idempotencyKey: 'msg-002_0',
    extractionConfidence: 'high',
    exceptions: [],
    validationErrors: [],
    status: 'READY',
  },
};

describe('POST /api/referrals', () => {
  beforeEach(() => {
    vi.spyOn(espocrmClient, 'createLead').mockResolvedValue({ success: true, leadId: 'lead-abc' });
    vi.spyOn(idempotencyStore, 'checkIdempotency').mockReturnValue(null);
    vi.spyOn(idempotencyStore, 'recordResult').mockImplementation(() => {});
  });

  it('processes a valid referral successfully', async () => {
    const app = makeApp();
    const res = await request(app).post('/api/referrals').send(validPayload);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.leadId).toBe('lead-abc');
    expect(res.body.duplicate).toBe(false);
  });

  it('returns 400 for invalid payload', async () => {
    const app = makeApp();
    const res = await request(app).post('/api/referrals').send({ invalid: true });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('VALIDATION_FAILED');
  });

  it('returns cached result for duplicate idempotency key', async () => {
    vi.spyOn(idempotencyStore, 'checkIdempotency').mockReturnValue({
      idempotencyKey: 'msg-002_0',
      success: true,
      leadId: 'cached-lead',
      processedAt: '2026-04-15T09:00:00.000Z',
      error: null,
    });

    const app = makeApp();
    const res = await request(app).post('/api/referrals').send(validPayload);
    expect(res.status).toBe(200);
    expect(res.body.duplicate).toBe(true);
    expect(res.body.leadId).toBe('cached-lead');
    expect(espocrmClient.createLead).not.toHaveBeenCalled();
  });

  it('returns 502 when EspoCRM fails', async () => {
    vi.spyOn(espocrmClient, 'createLead').mockResolvedValue({
      success: false,
      error: 'Connection refused',
    });

    const app = makeApp();
    const res = await request(app).post('/api/referrals').send(validPayload);
    expect(res.status).toBe(502);
    expect(res.body.success).toBe(false);
  });

  it('records result to idempotency store after success', async () => {
    const app = makeApp();
    await request(app).post('/api/referrals').send(validPayload);
    expect(idempotencyStore.recordResult).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, leadId: 'lead-abc' }),
    );
  });
});
