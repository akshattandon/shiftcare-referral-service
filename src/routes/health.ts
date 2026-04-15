import { Router } from 'express';
import { readFileSync } from 'fs';
import { join } from 'path';

const router = Router();
let version = '0.0.1';
try {
  const pkg = JSON.parse(readFileSync(join(__dirname, '../../package.json'), 'utf-8'));
  version = pkg.version;
} catch { /* ignore */ }

router.get('/', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'shiftcare-referral-service',
    version,
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

export default router;
