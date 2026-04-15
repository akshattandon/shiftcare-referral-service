import { EspoCRMLeadRequest } from '../contracts';
import { config } from '../config';
import { logger } from '../utils/logger';

export interface EspoCRMResult {
  success: boolean;
  leadId?: string;
  error?: string;
}

const LEAD_ENDPOINT = '/api/v1/Lead';
const TIMEOUT_MS = 15_000;

/**
 * Creates a Lead record in EspoCRM via the REST API.
 * Respects DRY_RUN mode — logs the payload without calling the API.
 */
export async function createLead(
  lead: EspoCRMLeadRequest,
  correlationId: string,
): Promise<EspoCRMResult> {
  if (config.dryRun) {
    logger.info('[DRY_RUN] Would create EspoCRM Lead', { correlationId, lead });
    return { success: true, leadId: `dry-run-${Date.now()}` };
  }

  const url = `${config.espocrm.url}${LEAD_ENDPOINT}`;

  logger.debug('Creating EspoCRM Lead', {
    correlationId,
    url,
    firstName: lead.firstName,
    lastName: lead.lastName,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': config.espocrm.apiKey,
      },
      body: JSON.stringify(lead),
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (!response.ok) {
      const body = await response.text();
      logger.warn('EspoCRM returned non-OK status', {
        correlationId,
        status: response.status,
        body: body.slice(0, 500),
      });
      return {
        success: false,
        error: `EspoCRM returned ${response.status}: ${body.slice(0, 200)}`,
      };
    }

    const data = (await response.json()) as { id?: string };

    logger.info('EspoCRM Lead created', { correlationId, leadId: data.id });
    return { success: true, leadId: data.id };
  } catch (err) {
    clearTimeout(timer);
    const message = err instanceof Error ? err.message : String(err);
    logger.error('EspoCRM API call failed', { correlationId, error: message });
    return { success: false, error: message };
  }
}
