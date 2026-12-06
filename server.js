import http from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { buildAgentCard, handleA2aJsonRpc, handleApproveGet, handleApprovePost } from './a2a.js';
import { ALLOWED_OAUTH_REDIRECTS, createGoogleTokenVerifier, createOAuthProvider } from './oauth.js';

const root = path.dirname(fileURLToPath(import.meta.url));
try {
  const envRaw = readFileSync(path.join(root, '.env'), 'utf8');
  for (const line of envRaw.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
} catch {}
const LIVE_MODEL = process.env.GEMINI_LIVE_MODEL || 'models/gemini-3.1-flash-live-preview';
const tokenRate = { count: 0, resetAt: Date.now() + 3600_000 };
const a2aRate = { count: 0, resetAt: Date.now() + 60_000 };
const demoRate = { count: 0, resetAt: Date.now() + 60_000 };
const demoSessions = new Map();
function getDemoSession(req) {
  const now = Date.now();
  for (const [k, v] of demoSessions) if (v.expiresAt <= now) demoSessions.delete(k);
  const rawId = String(req.headers['x-demo-session'] || '').trim();
  const sid = /^[a-z0-9-]{8,64}$/i.test(rawId) ? rawId : `demo-${crypto.randomUUID()}`;
  if (!demoSessions.has(sid)) {
    while (demoSessions.size >= 200) demoSessions.delete(demoSessions.keys().next().value);
    demoSessions.set(sid, { rows: [], expiresAt: now + 30 * 60_000 });
  }
  const sess = demoSessions.get(sid);
  sess.expiresAt = now + 30 * 60_000;
  return { sid, rows: sess.rows };
}
function submitDemo(rows, body) {
  const errors = validate(body);
  if (Object.keys(errors).length) return { status: 400, body: { errors } };
  const d = normalized(body);
  if (!body.confirmed || body.confirmationVersion !== body.draftVersion) return { status: 409, body: { error: 'Explicit confirmation is required for this draft version' } };
  const key = String(body.requestKey || '');
  if (!key) return { status: 400, body: { error: 'requestKey is required' } };
  const payload = JSON.stringify(d);
  const old = rows.find((r) => r.requestKey === key);
  if (old) {
    if (old.payload !== payload) return { status: 409, body: { error: 'Request key already used with different details' } };
    return { status: 200, body: old };
  }
  if (rows.length >= 20) return { status: 429, body: { error: 'Demo session record limit reached' } };
  const row = { requestId: 'VFE-DEMO-' + crypto.randomUUID(), requestKey: key, payload, details: d, createdAt: new Date().toISOString() };
  rows.push(row);
  return { status: 201, body: row };
}
const oauth = createOAuthProvider(() => ({
  clientId: process.env.OAUTH_CLIENT_ID || '',
  clientSecret: process.env.OAUTH_CLIENT_SECRET || '',
  adminPasscode: process.env.OAUTH_ADMIN_PASSCODE || '',
  allowedRedirects: ALLOWED_OAUTH_REDIRECTS
}), {
  log: (evt) => console.log('[OAUTH]', JSON.stringify(evt))
});
const verifyGoogleBearer = createGoogleTokenVerifier(() => ({
  clientId: process.env.GOOGLE_OAUTH_CLIENT_ID || process.env.OAUTH_CLIENT_ID || '',
  allowedEmails: process.env.ALLOWED_OAUTH_EMAIL || ''
}), {
  log: (evt) => console.log('[OAUTH]', JSON.stringify(evt))
});
function isGoogleOAuthMode() {
  const cid = process.env.GOOGLE_OAUTH_CLIENT_ID || process.env.OAUTH_CLIENT_ID || '';
  return cid.endsWith('.apps.googleusercontent.com');
}
function isTunneledRequest(req) {
  if (req.headers['cf-connecting-ip'] || req.headers['cf-ray'] || req.headers['x-forwarded-for'] || req.headers['x-forwarded-host']) return true;
  const host = String(req.headers.host || '').split(':')[0].toLowerCase();
  return Boolean(host && host !== '127.0.0.1' && host !== 'localhost');
}
async function mintVoiceToken(req) {
  const addr = req.socket?.remoteAddress || '';
  if (isTunneledRequest(req) || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(addr)) return { status: 403, body: { error: 'Local prototype access only' } };
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { status: 503, body: { error: 'GEMINI_API_KEY not configured' } };
  if (Date.now() > tokenRate.resetAt) { tokenRate.count = 0; tokenRate.resetAt = Date.now() + 3600_000; }
  if (tokenRate.count >= 20) return { status: 429, body: { error: 'Local session token limit reached' } };
  tokenRate.count += 1;
  const expireTime = new Date(Date.now() + 5 * 60_000).toISOString();
  const r = await fetch('https://generativelanguage.googleapis.com/v1alpha/auth_tokens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({ uses: 1, expireTime })
  });
  if (!r.ok) return { status: r.status === 429 ? 429 : 502, body: { error: `Token service error (${r.status})` } };
  const data = await r.json();
  return { status: 200, body: { token: data.name, model: LIVE_MODEL, wsEndpoint: 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained' } };
}
const dataDir = process.env.VFE_DATA_DIR ? path.resolve(process.env.VFE_DATA_DIR) : path.join(root, 'data'); const dbFile = path.join(dataDir, 'requests.json');
let writeQueue = Promise.resolve();
async function load(){ try{return JSON.parse(await readFile(dbFile,'utf8'))}catch(e){if(e.code==='ENOENT')return [];throw e} }
function validate(d){ const errors={}; for(const k of ['dealerName','city','taxIdentifier']) if(typeof d?.[k]!=='string'||!d[k].trim()) errors[k]='Required'; if(d?.taxIdentifier&&!/^DEMO-GST-[A-Z0-9-]+$/i.test(d.taxIdentifier.trim())) errors.taxIdentifier='Use synthetic format DEMO-GST-001'; return errors }
function normalized(d){return {dealerName:d.dealerName.trim(),city:d.city.trim(),taxIdentifier:d.taxIdentifier.trim().toUpperCase()}}
async function persist(rows){await mkdir(dataDir,{recursive:true}); const tmp=dbFile+'.tmp'; await writeFile(tmp,JSON.stringify(rows,null,2)); await rename(tmp,dbFile)}
async function submit(body){ const errors=validate(body); if(Object.keys(errors).length)return {status:400,body:{errors}}; const d=normalized(body); if(!body.confirmed||body.confirmationVersion!==body.draftVersion)return {status:409,body:{error:'Explicit confirmation is required for this draft version'}}; const key=String(body.requestKey||''); if(!key)return {status:400,body:{error:'requestKey is required'}}; return writeQueue=writeQueue.then(async()=>{const rows=await load();const payload=JSON.stringify(d);const old=rows.find(r=>r.requestKey===key);if(old){if(old.payload!==payload)return {status:409,body:{error:'Request key already used with different details'}};return {status:200,body:old}} const row={requestId:'VFE-'+crypto.randomUUID(),requestKey:key,payload,details:d,createdAt:new Date().toISOString()};rows.push(row);await persist(rows);return {status:201,body:row}})}
const server=http.createServer(async(req,res)=>{const urlObj=new URL(req.url,'http://127.0.0.1');const pathname=urlObj.pathname;res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization, X-Demo-Session');if(req.method==='OPTIONS'){res.writeHead(204);return res.end()} if(pathname==='/api/mode'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({publicDemo:isTunneledRequest(req)}))} if(pathname==='/api/demo/requests'){if(Date.now()>demoRate.resetAt){demoRate.count=0;demoRate.resetAt=Date.now()+60_000}if(demoRate.count>=30){res.writeHead(429,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'Demo rate limit exceeded'}))}demoRate.count+=1;const {sid,rows}=getDemoSession(req);res.setHeader('X-Demo-Session',sid);if(req.method==='GET'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({demoSession:sid,count:rows.length,requests:rows}))}if(req.method==='POST'){let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{try{const out=submitDemo(rows,JSON.parse(raw));res.writeHead(out.status,{'Content-Type':'application/json'});res.end(JSON.stringify(out.body))}catch{res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Invalid JSON'}))}});return}} const proto=String(req.headers['x-forwarded-proto']||'').split(',')[0].trim()||(isTunneledRequest(req)?'https':'http');const base=process.env.VFE_PUBLIC_URL||`${proto}://${req.headers.host||'127.0.0.1:5173'}`; if((pathname==='/.well-known/agent-card.json'||pathname==='/.well-known/agent.json')&&req.method==='GET'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(buildAgentCard(base,{requireAuth:Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID||process.env.OAUTH_CLIENT_ID||process.env.A2A_AUTH_TOKEN),oauth:Boolean(process.env.OAUTH_CLIENT_ID),googleOAuth:isGoogleOAuthMode()}),null,2))} if(pathname==='/.well-known/oauth-authorization-server'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({issuer:base,authorization_endpoint:`${base}/oauth/authorize`,token_endpoint:`${base}/oauth/token`,response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['client_secret_basic','client_secret_post'],scopes_supported:['dealer:onboard']}))} if(pathname==='/oauth/authorize'&&req.method==='GET'){const out=oauth.handleAuthorizeGet(urlObj);res.writeHead(out.status,out.headers);return res.end(out.body)} if(pathname==='/oauth/authorize'&&req.method==='POST'){let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{const out=oauth.handleAuthorizePost(raw);res.writeHead(out.status,out.headers);res.end(out.body)});return} if(pathname==='/oauth/token'&&req.method==='POST'){let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{const out=oauth.handleTokenPost(req.headers,raw);res.writeHead(out.status,{'Content-Type':'application/json','Cache-Control':'no-store','Pragma':'no-cache'});res.end(JSON.stringify(out.body))});return} if(pathname.startsWith('/approve/')&&req.method==='GET'){const key=decodeURIComponent(pathname.slice('/approve/'.length));const out=handleApproveGet(key);res.writeHead(out.status,out.headers);return res.end(out.body)} if(pathname.startsWith('/approve/')&&req.method==='POST'){const key=decodeURIComponent(pathname.slice('/approve/'.length));let raw='';req.on('data',c=>raw+=c);req.on('end',async()=>{const out=await handleApprovePost(key,raw,process.env.OAUTH_ADMIN_PASSCODE||'',{submit});res.writeHead(out.status,out.headers);res.end(out.body)});return} if(pathname==='/a2a'&&req.method==='POST'){const tunneled=isTunneledRequest(req);const googleMode=isGoogleOAuthMode();const hasAuthCfg=googleMode||Boolean(process.env.OAUTH_CLIENT_ID||process.env.A2A_AUTH_TOKEN);if(tunneled&&!hasAuthCfg){res.writeHead(503,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'OAuth or A2A_AUTH_TOKEN required for tunneled access'}))}if(googleMode&&tunneled){const gAuth=await verifyGoogleBearer(req.headers.authorization);if(!gAuth.ok){res.writeHead(gAuth.status||401,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:gAuth.error||'Unauthorized'}))}}else if(googleMode){const localOk=oauth.verifyBearerToken(req.headers.authorization,process.env.A2A_AUTH_TOKEN||'').ok;if(!localOk){const gAuth=await verifyGoogleBearer(req.headers.authorization);if(!gAuth.ok){res.writeHead(gAuth.status||401,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:gAuth.error||'Unauthorized'}))}}}else if(hasAuthCfg){const auth=oauth.verifyBearerToken(req.headers.authorization,process.env.A2A_AUTH_TOKEN||'');if(!auth.ok){res.writeHead(401,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'Unauthorized'}))}}if(Date.now()>a2aRate.resetAt){a2aRate.count=0;a2aRate.resetAt=Date.now()+60_000}if(a2aRate.count>=30){res.writeHead(429,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'A2A rate limit exceeded'}))}a2aRate.count+=1;let raw='';req.on('data',c=>raw+=c);req.on('end',async()=>{try{const out=await handleA2aJsonRpc(JSON.parse(raw),{validate,normalized,submit,publicBaseUrl:base,log:(evt)=>console.log('[A2A]',JSON.stringify(evt))});res.writeHead(out.status,{'Content-Type':'application/json'});res.end(JSON.stringify(out.body))}catch(e){res.writeHead(400,{'Content-Type':'application/json'});res.end(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}}))}});return} if(pathname==='/api/voice/token'&&req.method==='POST'){const out=await mintVoiceToken(req);res.writeHead(out.status,{'Content-Type':'application/json'});return res.end(JSON.stringify(out.body))} if(pathname==='/api/requests'&&req.method==='GET'){if(isTunneledRequest(req)){res.writeHead(403,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'Local prototype access only'}))}const rows=await load();res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({count:rows.length,requests:rows}))} if(pathname==='/api/requests'&&req.method==='POST'){if(isTunneledRequest(req)){res.writeHead(403,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'Local prototype access only'}))}let raw='';req.on('data',c=>raw+=c);req.on('end',async()=>{try{const out=await submit(JSON.parse(raw));res.writeHead(out.status,{'Content-Type':'application/json'});res.end(JSON.stringify(out.body))}catch(e){res.writeHead(400);res.end(JSON.stringify({error:'Invalid JSON'}))}});return} if(pathname==='/'||pathname==='/index.html'){res.writeHead(200,{'Content-Type':'text/html'});return res.end(await readFile(path.join(root,'index.html')))}if(pathname==='/voice-adapter.js'){res.writeHead(200,{'Content-Type':'application/javascript'});return res.end(await readFile(path.join(root,'voice-adapter.js')))}res.writeHead(404);res.end('Not found')});
if(process.argv[1]===fileURLToPath(import.meta.url))server.listen(5173,'127.0.0.1',()=>console.log('VoiceFlow Enterprise: http://127.0.0.1:5173'));
export { server, validate, normalized, submit, dbFile, oauth, verifyGoogleBearer };
