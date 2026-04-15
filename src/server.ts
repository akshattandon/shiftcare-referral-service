import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { validateConfig, config } from './config';
import { logger } from './utils/logger';
import { authMiddleware } from './middleware/auth';
import { errorHandler } from './middleware/error-handler';
import healthRouter from './routes/health';
import referralsRouter from './routes/referrals';

validateConfig();

const app = express();

app.use(helmet());
app.use(express.json({ limit: '5mb' }));
app.use(rateLimit({ windowMs: 60_000, max: 60, standardHeaders: true, legacyHeaders: false }));

// Health check — no auth
app.use('/api/health', healthRouter);

// All referral routes require API key
app.use(authMiddleware);
app.use('/api/referrals', referralsRouter);

app.use(errorHandler);

app.listen(config.port, () => {
  logger.info('shiftcare-referral-service started', {
    port: config.port,
    dryRun: config.dryRun,
    espocrmUrl: config.espocrm.url,
  });
});

export { app };
