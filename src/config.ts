import dotenv from 'dotenv';
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT ?? '3300', 10),
  apiKey: process.env.API_KEY ?? '',
  logLevel: process.env.LOG_LEVEL ?? 'info',
  espocrm: {
    url: process.env.ESPOCRM_URL ?? 'http://localhost:8070',
    apiKey: process.env.ESPOCRM_API_KEY ?? '',
  },
  dryRun: process.env.DRY_RUN === 'true',
} as const;

export function validateConfig(): void {
  const missing: string[] = [];
  if (!config.apiKey) missing.push('API_KEY');
  if (!config.espocrm.apiKey) missing.push('ESPOCRM_API_KEY');

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}. ` +
        'Copy .env.example to .env and fill in all required values.',
    );
  }
}
