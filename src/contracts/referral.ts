import { z } from 'zod';
import { attachmentDescriptorSchema, emailMetadataSchema, extractionConfidenceSchema, processingStatusSchema } from './common';

// ── Exception types ────────────────────────────────────────────────────────

export const referralExceptionTypeSchema = z.enum([
  'MISSING_NDIS_NUMBER',
  'MISSING_PLAN_DATES',
  'MISSING_BUDGET',
  'SINGLE_WORD_NAME',
  'INVALID_BUDGET_AMOUNT',
  'MISSING_CATEGORIES',
  'LOW_CONFIDENCE_EXTRACTION',
]);

export type ReferralExceptionType = z.infer<typeof referralExceptionTypeSchema>;

// ── Budget line item ───────────────────────────────────────────────────────

export const budgetLineItemSchema = z.object({
  category: z.string(),
  amount: z.number().min(0),
  description: z.string().optional(),
});

export type BudgetLineItem = z.infer<typeof budgetLineItemSchema>;

// ── ShiftCareReferralPayload ───────────────────────────────────────────────

export const shiftCareReferralPayloadSchema = z
  .object({
    emailMetadata: emailMetadataSchema,
    attachment: attachmentDescriptorSchema,
    referral: z
      .object({
        participantFirstName: z.string().min(1),
        participantLastName: z.string().min(1),
        ndisNumber: z.string().nullable(),
        planStartDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD')
          .nullable(),
        planEndDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD')
          .nullable(),
        supportType: z.string().nullable(),
        categories: z.array(z.string()),
        budgetLineItems: z.array(budgetLineItemSchema),
        notes: z.string().nullable(),
      })
      .strict(),
    processing: z
      .object({
        idempotencyKey: z.string().min(1),
        extractionConfidence: extractionConfidenceSchema,
        exceptions: z.array(
          z.object({
            type: referralExceptionTypeSchema,
            message: z.string(),
            field: z.string().optional(),
          }),
        ),
        validationErrors: z.array(z.string()),
        status: processingStatusSchema,
      })
      .strict(),
  })
  .strict();

export type ShiftCareReferralPayload = z.infer<typeof shiftCareReferralPayloadSchema>;

// ── Raw extracted data ─────────────────────────────────────────────────────

export interface RawReferralExtraction {
  participantName: string | null;
  ndisNumber: string | null;
  planStartDate: string | null;
  planEndDate: string | null;
  supportType: string | null;
  categories: string[];
  budgetLineItems: Array<{
    category: string;
    amount: number | string;
    description?: string;
  }>;
  notes: string | null;
}

// ── EspoCRM Lead request (shiftcare-referral-service -> EspoCRM) ──────────

export interface EspoCRMLeadRequest {
  firstName: string;
  lastName: string;
  emailAddress: string;
  status: 'New';
  accountName: string;
  source: string;
  opportunityAmount: string;
  description: string;
}
