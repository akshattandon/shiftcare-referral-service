#!/usr/bin/env node
/**
 * Generates a cryptographically secure 256-bit API key (64 hex characters).
 * Run once per environment, then set API_KEY in .env and in n8n (or any HTTP client).
 *
 * Usage:
 *   npm run generate-key
 *   node scripts/generate-api-key.js
 */
const crypto = require('crypto');
const key = crypto.randomBytes(32).toString('hex');
console.log('\nGenerated API key (256-bit hex, 64 characters):');
console.log(key);
console.log('\nConfigure the same value in:');
console.log('  1. shiftcare-referral-service/.env  ->  API_KEY=' + key);
console.log('  2. n8n: credential used by the HTTP Request node (header X-API-Key)');
console.log('\nKeep this secret. Do not commit .env or share the key in chat/logs.\n');
