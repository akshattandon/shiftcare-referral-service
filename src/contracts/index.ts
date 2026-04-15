export {
  emailMetadataSchema,
  attachmentDescriptorSchema,
  extractionConfidenceSchema,
  processingStatusSchema,
} from './common';
export type { EmailMetadata, AttachmentDescriptor, ExtractionConfidence, ProcessingStatus } from './common';

export {
  referralExceptionTypeSchema,
  budgetLineItemSchema,
  shiftCareReferralPayloadSchema,
} from './referral';
export type {
  ReferralExceptionType,
  BudgetLineItem,
  ShiftCareReferralPayload,
  RawReferralExtraction,
  EspoCRMLeadRequest,
} from './referral';
