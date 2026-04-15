import { z } from 'zod';

// ── Email ──────────────────────────────────────────────────────────────────

export const emailMetadataSchema = z
  .object({
    messageId: z.string().min(1),
    subject: z.string(),
    sender: z.string().email(),
    receivedAt: z.string().datetime(),
    conversationId: z.string().optional(),
  })
  .strict();

export type EmailMetadata = z.infer<typeof emailMetadataSchema>;

// ── Attachment ─────────────────────────────────────────────────────────────

export const attachmentDescriptorSchema = z
  .object({
    filename: z.string().min(1),
    index: z.number().int().min(0),
    sizeBytes: z.number().int().min(1),
    contentType: z.literal('application/pdf'),
  })
  .strict();

export type AttachmentDescriptor = z.infer<typeof attachmentDescriptorSchema>;

// ── Processing shared types ────────────────────────────────────────────────

export const extractionConfidenceSchema = z.enum(['high', 'medium', 'low']);
export type ExtractionConfidence = z.infer<typeof extractionConfidenceSchema>;

export const processingStatusSchema = z.enum(['READY', 'NEEDS_REVIEW', 'REJECTED']);
export type ProcessingStatus = z.infer<typeof processingStatusSchema>;
