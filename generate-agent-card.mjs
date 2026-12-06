import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAgentCard } from './a2a.js';

const url = process.argv[2];
if (!url || !/^https:\/\/[a-z0-9.-]+/i.test(url)) {
  console.error('Usage: node generate-agent-card.mjs https://<tunnel-subdomain>.trycloudflare.com [--auth]');
  process.exit(1);
}
const isGoogle = process.argv.includes('--google') || Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID) || String(process.env.OAUTH_CLIENT_ID || '').endsWith('.apps.googleusercontent.com');
const requireAuth = process.argv.includes('--auth') || process.argv.includes('--oauth') || isGoogle || Boolean(process.env.OAUTH_CLIENT_ID || process.env.A2A_AUTH_TOKEN);
const card = buildAgentCard(url, { requireAuth, oauth: true, googleOAuth: isGoogle });
const outPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'agent-card.json');
writeFileSync(outPath, JSON.stringify(card, null, 2) + '\n');
console.log('Generated', outPath, 'for', card.url, 'auth=' + requireAuth);
