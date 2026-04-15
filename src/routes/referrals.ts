import { Router, Request, Response, NextFunction } from 'express';
import { shiftCareReferralPayloadSchema } from '../contracts';
import { mapReferralToLead } from '../services/field-mapper';
import { createLead } from '../services/espocrm-client';
import { checkIdempotency, recordResult } from '../utils/idempotency-store';
import { logger } from '../utils/logger';

const router = Router();

router.post('/', async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const correlationId = (req.headers['x-correlation-id'] as string) ?? 'unknown';
  const startTime = Date.now();

  try {
    // ── 1. Validate payload ──────────────────────────────────────────────
    const parsed = shiftCareReferralPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      logger.warn('Referral payload failed validation', { correlationId, issues: parsed.error.issues });
      res.status(400).json({
        success: false,
        error: 'VALIDATION_FAILED',
        details: parsed.error.issues,
      });
      return;
    }

    const payload = parsed.data;
    const idempotencyKey = payload.processing.idempotencyKey;

    logger.info('Referral accepted', {
      correlationId,
      idempotencyKey,
      participant: `${payload.referral.participantFirstName} ${payload.referral.participantLastName}`,
      status: payload.processing.status,
    });

    // ── 2. Idempotency check ─────────────────────────────────────────────
    const existing = checkIdempotency(idempotencyKey);
    if (existing) {
      logger.info('Duplicate referral — returning cached result', { correlationId, idempotencyKey });
      res.status(200).json({
        success: true,
        duplicate: true,
        leadId: existing.leadId,
        processedAt: existing.processedAt,
      });
      return;
    }

    // ── 3. Map to EspoCRM Lead ───────────────────────────────────────────
    const lead = mapReferralToLead(payload);

    logger.debug('Mapped referral to EspoCRM Lead', {
      correlationId,
      firstName: lead.firstName,
      lastName: lead.lastName,
      accountName: lead.accountName,
    });

    // ── 4. Create Lead via EspoCRM ───────────────────────────────────────
    const result = await createLead(lead, correlationId);
    const processingTimeMs = Date.now() - startTime;

    // ── 5. Record outcome (success + failure) ────────────────────────────
    recordResult({
      idempotencyKey,
      success: result.success,
      leadId: result.leadId ?? null,
      processedAt: new Date().toISOString(),
      error: result.error ?? null,
    });

    if (!result.success) {
      logger.error('EspoCRM Lead creation failed', { correlationId, idempotencyKey, error: result.error });
      res.status(502).json({
        success: false,
        error: result.error,
        processingTimeMs,
      });
      return;
    }

    logger.info('Referral processed successfully', { correlationId, idempotencyKey, leadId: result.leadId, processingTimeMs });
    res.status(200).json({
      success: true,
      duplicate: false,
      leadId: result.leadId,
      processingTimeMs,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
