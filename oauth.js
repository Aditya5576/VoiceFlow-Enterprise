import crypto from 'node:crypto';

/**
 * Minimal, self-contained OAuth 2.0 Authorization Code provider (with PKCE S256,
 * state preservation, exact redirect_uri allowlist, CSRF-protected consent POST,
 * HTTP Basic / form client auth, bounded storage, and rate limiting).
 */

export const ALLOWED_OAUTH_REDIRECTS = Object.freeze([
  'https://vertexaisearch.cloud.google.com/oauth-redirect',
  'https://vertexaisearch.cloud.google.com/static/oauth/oauth.html'
]);

const MAX_STORE_SIZE = 500;

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pruneBounded(map) {
  const now = Date.now();
  for (const [k, v] of map) {
    if (v.expiresAt && v.expiresAt <= now) map.delete(k);
  }
  while (map.size >= MAX_STORE_SIZE) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

export function isAllowedRedirectUri(uri, allowlist = ALLOWED_OAUTH_REDIRECTS) {
  try {
    const u = new URL(uri);
    return allowlist.some((allowed) => {
      const a = new URL(allowed);
      return u.origin === a.origin && u.pathname === a.pathname;
    });
  } catch {
    return false;
  }
}

export function createOAuthProvider(getConfig, { log = () => {} } = {}) {
  const csrfSessions = new Map();
  const authCodes = new Map();
  const accessTokens = new Map();
  const refreshTokens = new Map();
  const rateState = { count: 0, resetAt: Date.now() + 60_000 };

  function checkRateLimit() {
    const now = Date.now();
    if (now > rateState.resetAt) {
      rateState.count = 0;
      rateState.resetAt = now + 60_000;
    }
    if (rateState.count >= 30) return false;
    rateState.count += 1;
    return true;
  }

  function handleAuthorizeGet(urlObj) {
    if (!checkRateLimit()) return { status: 429, headers: { 'Content-Type': 'text/plain' }, body: 'Rate limit exceeded' };
    const cfg = getConfig();
    if (!cfg.clientId || !cfg.clientSecret || !cfg.adminPasscode) {
      return { status: 503, headers: { 'Content-Type': 'text/plain' }, body: 'OAuth not configured' };
    }
    const responseType = urlObj.searchParams.get('response_type');
    const clientId = urlObj.searchParams.get('client_id') || '';
    const redirectUri = urlObj.searchParams.get('redirect_uri') || '';
    const state = urlObj.searchParams.get('state') || '';
    const scope = urlObj.searchParams.get('scope') || 'dealer:onboard';
    const codeChallenge = urlObj.searchParams.get('code_challenge') || '';
    const codeChallengeMethod = urlObj.searchParams.get('code_challenge_method') || '';

    if (!timingSafeEqualStr(clientId, cfg.clientId)) {
      log({ stage: 'authorize_get', status: 400, error: 'invalid_client_id' });
      return { status: 400, headers: { 'Content-Type': 'text/plain' }, body: 'Invalid client_id' };
    }
    if (!isAllowedRedirectUri(redirectUri, cfg.allowedRedirects)) {
      log({ stage: 'authorize_get', status: 400, error: 'invalid_redirect_uri' });
      return { status: 400, headers: { 'Content-Type': 'text/plain' }, body: 'Invalid redirect_uri' };
    }
    if (responseType !== 'code') {
      log({ stage: 'authorize_get', status: 400, error: 'unsupported_response_type' });
      return { status: 400, headers: { 'Content-Type': 'text/plain' }, body: 'Unsupported response_type' };
    }
    if (codeChallenge && codeChallengeMethod !== 'S256') {
      log({ stage: 'authorize_get', status: 400, error: 'unsupported_pkce_method' });
      return { status: 400, headers: { 'Content-Type': 'text/plain' }, body: 'Only PKCE S256 is supported' };
    }
    log({ stage: 'authorize_get', ts: new Date().toISOString(), status: 200, redirectPath: new URL(redirectUri).pathname, hasState: Boolean(state), hasPkce: Boolean(codeChallenge), scope });

    pruneBounded(csrfSessions);
    const csrfToken = crypto.randomBytes(24).toString('hex');
    csrfSessions.set(csrfToken, {
      clientId,
      redirectUri,
      state,
      scope,
      codeChallenge,
      codeChallengeMethod,
      expiresAt: Date.now() + 5 * 60_000
    });

    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>VoiceFlow Enterprise — OAuth Consent</title>
<style>body{font-family:system-ui,sans-serif;background:#f1f5f9;margin:0;padding:24px}main{max-width:440px;margin:40px auto;background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:24px}h1{font-size:1.15rem;margin-top:0}label{display:block;font-weight:600;margin:12px 0 4px}input{width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:8px;box-sizing:border-box}button{margin-top:16px;padding:10px 16px;border-radius:8px;border:1px solid #1d4ed8;background:#1d4ed8;color:#fff;font-weight:600;cursor:pointer}button.sec{background:#fff;color:#0f172a;border-color:#cbd5e1;margin-left:8px}</style>
</head><body><main>
<h1>Authorize VoiceFlow Enterprise A2A</h1>
<p>Client: <strong>${escapeHtml(clientId)}</strong><br>Scopes: <code>${escapeHtml(scope)}</code></p>
<form id="consentForm" method="POST" action="/oauth/authorize">
<input type="hidden" name="csrf_token" value="${escapeHtml(csrfToken)}">
<input type="hidden" id="actField" name="action" value="approve">
<label for="passcode">Owner Approval Passcode</label>
<input id="passcode" name="passcode" type="password" required autocomplete="off">
<div>
<button id="approveBtn" type="submit" onclick="document.getElementById('actField').value='approve'">Approve</button>
<button id="denyBtn" type="submit" class="sec" formnovalidate onclick="document.getElementById('actField').value='deny'">Deny</button>
</div></form>
<script>document.getElementById('consentForm').addEventListener('submit',function(){setTimeout(function(){document.getElementById('approveBtn').disabled=true;document.getElementById('denyBtn').disabled=true;},0);});</script>
</main></body></html>`;
    return { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: html };
  }

  function handleAuthorizePost(rawBody) {
    if (!checkRateLimit()) return { status: 429, headers: { 'Content-Type': 'text/plain' }, body: 'Rate limit exceeded' };
    const cfg = getConfig();
    const params = new URLSearchParams(rawBody);
    const csrfToken = params.get('csrf_token') || '';
    const action = params.get('action') || '';
    const passcode = params.get('passcode') || '';

    const sess = csrfSessions.get(csrfToken);
    csrfSessions.delete(csrfToken);
    if (!sess || sess.expiresAt <= Date.now()) {
      log({ stage: 'authorize_post', status: 400, error: 'invalid_or_expired_csrf' });
      return { status: 400, headers: { 'Content-Type': 'text/plain' }, body: 'Invalid or expired authorization session' };
    }

    const redirect = new URL(sess.redirectUri);
    if (action !== 'approve') {
      log({ stage: 'authorize_post', status: 302, action: 'deny' });
      redirect.searchParams.set('error', 'access_denied');
      if (sess.state) redirect.searchParams.set('state', sess.state);
      return { status: 302, headers: { Location: redirect.toString(), 'Cache-Control': 'no-store' }, body: '' };
    }

    if (!timingSafeEqualStr(passcode, cfg.adminPasscode)) {
      log({ stage: 'authorize_post', status: 403, error: 'invalid_passcode' });
      return { status: 403, headers: { 'Content-Type': 'text/plain' }, body: 'Invalid owner passcode' };
    }

    pruneBounded(authCodes);
    const code = crypto.randomBytes(24).toString('hex');
    authCodes.set(code, {
      clientId: sess.clientId,
      redirectUri: sess.redirectUri,
      scope: sess.scope,
      codeChallenge: sess.codeChallenge,
      codeChallengeMethod: sess.codeChallengeMethod,
      expiresAt: Date.now() + 60_000
    });
    redirect.searchParams.set('code', code);
    if (sess.state) redirect.searchParams.set('state', sess.state);
    log({ stage: 'authorize_post', ts: new Date().toISOString(), status: 302, action: 'approve', redirectPath: redirect.pathname, hasState: Boolean(sess.state) });
    return { status: 302, headers: { Location: redirect.toString(), 'Cache-Control': 'no-store' }, body: '' };
  }

  function handleTokenPost(reqHeaders, rawBody) {
    if (!checkRateLimit()) return { status: 429, body: { error: 'rate_limit_exceeded' } };
    const cfg = getConfig();
    if (!cfg.clientId || !cfg.clientSecret) {
      return { status: 503, body: { error: 'oauth_not_configured' } };
    }

    let params;
    const ct = String(reqHeaders['content-type'] || '').toLowerCase();
    if (ct.includes('application/json')) {
      try {
        const obj = JSON.parse(rawBody || '{}');
        params = new URLSearchParams(obj);
      } catch {
        return { status: 400, body: { error: 'invalid_request' } };
      }
    } else {
      params = new URLSearchParams(rawBody);
    }

    let clientId = params.get('client_id') || '';
    let clientSecret = params.get('client_secret') || '';
    let authMethod = clientId ? 'body' : 'none';
    const authHeader = String(reqHeaders.authorization || '');
    const basicMatch = authHeader.match(/^Basic\s+(.+)$/i);
    if (basicMatch) {
      authMethod = 'basic';
      try {
        const decoded = Buffer.from(basicMatch[1].trim(), 'base64').toString('utf8');
        const idx = decoded.indexOf(':');
        if (idx >= 0) {
          clientId = decodeURIComponent(decoded.slice(0, idx));
          clientSecret = decodeURIComponent(decoded.slice(idx + 1));
        }
      } catch {
        log({ stage: 'token_post', status: 401, authMethod, error: 'malformed_basic_auth' });
        return { status: 401, body: { error: 'invalid_client' } };
      }
    }

    if (!timingSafeEqualStr(clientId, cfg.clientId) || !timingSafeEqualStr(clientSecret, cfg.clientSecret)) {
      log({ stage: 'token_post', status: 401, authMethod, error: 'invalid_client' });
      return { status: 401, body: { error: 'invalid_client' } };
    }

    const grantType = params.get('grant_type');
    if (grantType === 'refresh_token') {
      const rt = params.get('refresh_token') || '';
      const rRec = refreshTokens.get(rt);
      if (!rRec || rRec.expiresAt <= Date.now() || !timingSafeEqualStr(rRec.clientId, clientId)) {
        log({ stage: 'token_post', status: 400, grantType, authMethod, error: 'invalid_refresh_token' });
        return { status: 400, body: { error: 'invalid_grant' } };
      }
      pruneBounded(accessTokens);
      const accessToken = crypto.randomBytes(32).toString('hex');
      accessTokens.set(accessToken, { clientId, scope: rRec.scope, expiresAt: Date.now() + 3600_000 });
      log({ stage: 'token_post', status: 200, grantType, authMethod });
      return {
        status: 200,
        body: { access_token: accessToken, token_type: 'Bearer', expires_in: 3600, refresh_token: rt, scope: rRec.scope }
      };
    }

    if (grantType !== 'authorization_code') {
      log({ stage: 'token_post', status: 400, grantType, authMethod, error: 'unsupported_grant_type' });
      return { status: 400, body: { error: 'unsupported_grant_type' } };
    }

    const code = params.get('code') || '';
    const redirectUri = params.get('redirect_uri') || '';
    const codeVerifier = params.get('code_verifier') || '';

    const rec = authCodes.get(code);
    authCodes.delete(code);
    if (!rec || rec.expiresAt <= Date.now()) {
      log({ stage: 'token_post', status: 400, grantType, authMethod, error: 'invalid_or_expired_code' });
      return { status: 400, body: { error: 'invalid_grant' } };
    }
    if (!timingSafeEqualStr(rec.clientId, clientId) || rec.redirectUri !== redirectUri) {
      log({ stage: 'token_post', status: 400, grantType, authMethod, redirectMatch: rec.redirectUri === redirectUri, error: 'client_or_redirect_mismatch' });
      return { status: 400, body: { error: 'invalid_grant' } };
    }
    if (rec.codeChallenge) {
      if (!codeVerifier) {
        log({ stage: 'token_post', status: 400, grantType, authMethod, error: 'missing_code_verifier' });
        return { status: 400, body: { error: 'invalid_grant' } };
      }
      const computed = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
      if (!timingSafeEqualStr(computed, rec.codeChallenge)) {
        log({ stage: 'token_post', status: 400, grantType, authMethod, error: 'pkce_mismatch' });
        return { status: 400, body: { error: 'invalid_grant' } };
      }
    }

    pruneBounded(accessTokens);
    pruneBounded(refreshTokens);
    const accessToken = crypto.randomBytes(32).toString('hex');
    const refreshToken = crypto.randomBytes(32).toString('hex');
    accessTokens.set(accessToken, {
      clientId,
      scope: rec.scope,
      expiresAt: Date.now() + 3600_000
    });
    refreshTokens.set(refreshToken, {
      clientId,
      scope: rec.scope,
      expiresAt: Date.now() + 24 * 3600_000
    });
    log({ stage: 'token_post', status: 200, grantType, authMethod, hasPkce: Boolean(rec.codeChallenge) });
    return {
      status: 200,
      body: {
        access_token: accessToken,
        token_type: 'Bearer',
        expires_in: 3600,
        refresh_token: refreshToken,
        scope: rec.scope
      }
    };
  }

  function verifyBearerToken(authHeader, fallbackStaticToken = '') {
    const hdr = String(authHeader || '');
    if (!hdr.startsWith('Bearer ')) return { ok: false };
    const tok = hdr.slice(7).trim();
    if (!tok) return { ok: false };
    const rec = accessTokens.get(tok);
    if (rec) {
      if (rec.expiresAt <= Date.now()) {
        accessTokens.delete(tok);
        return { ok: false };
      }
      return { ok: true, scope: rec.scope, subject: 'oauth-user' };
    }
    if (fallbackStaticToken && timingSafeEqualStr(tok, fallbackStaticToken)) {
      return { ok: true, scope: 'dealer:onboard', subject: 'static-token' };
    }
    return { ok: false };
  }

  return {
    handleAuthorizeGet,
    handleAuthorizePost,
    handleTokenPost,
    verifyBearerToken
  };
}

export function createGoogleTokenVerifier(getConfig, { fetchFn = fetch, log = () => {} } = {}) {
  const cache = new Map();

  return async function verifyGoogleBearer(authHeader) {
    const cfg = getConfig();
    const clientId = String(cfg.clientId || '').trim();
    const allowedEmails = String(cfg.allowedEmails || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    if (!clientId || allowedEmails.length === 0) {
      log({ stage: 'google_token_verify', ok: false, reason: 'missing_client_or_allowlist' });
      return { ok: false, status: 503, error: 'Google OAuth allowlist not configured' };
    }

    const hdr = String(authHeader || '');
    const m = hdr.match(/^Bearer\s+(.+)$/i);
    const token = m ? m[1].trim() : '';
    if (!token) {
      return { ok: false, status: 401, error: 'Unauthorized' };
    }

    const cacheKey = crypto.createHash('sha256').update(token).digest('hex');
    const cached = cache.get(cacheKey);
    if (cached) {
      if (cached.expiresAt > Date.now()) {
        return { ok: true, email: cached.email, scope: cached.scope };
      }
      cache.delete(cacheKey);
    }

    let info;
    try {
      const res = await fetchFn('https://oauth2.googleapis.com/tokeninfo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ access_token: token })
      });
      if (!res.ok) {
        log({ stage: 'google_token_verify', ok: false, reason: `tokeninfo_${res.status}` });
        return { ok: false, status: 401, error: 'Unauthorized' };
      }
      info = await res.json();
    } catch {
      log({ stage: 'google_token_verify', ok: false, reason: 'tokeninfo_network_error' });
      return { ok: false, status: 503, error: 'Token verification unavailable' };
    }

    const aud = String(info.aud || info.azp || '');
    if (!timingSafeEqualStr(aud, clientId)) {
      log({ stage: 'google_token_verify', ok: false, reason: 'audience_mismatch' });
      return { ok: false, status: 401, error: 'Unauthorized' };
    }

    const expMs = Number(info.exp) * 1000;
    const expiresInSec = Number(info.expires_in);
    if (!Number.isFinite(expMs) || expMs <= Date.now() || (Number.isFinite(expiresInSec) && expiresInSec <= 0)) {
      log({ stage: 'google_token_verify', ok: false, reason: 'token_expired' });
      return { ok: false, status: 401, error: 'Unauthorized' };
    }

    const scopes = String(info.scope || '').split(/\s+/).filter(Boolean);
    const hasOpenid = scopes.includes('openid');
    const hasEmail = scopes.includes('email') || scopes.includes('https://www.googleapis.com/auth/userinfo.email');
    if (!hasOpenid || !hasEmail) {
      log({ stage: 'google_token_verify', ok: false, reason: 'insufficient_scope' });
      return { ok: false, status: 401, error: 'Unauthorized' };
    }

    const email = String(info.email || '').trim().toLowerCase();
    const verified = info.email_verified === true || String(info.email_verified).toLowerCase() === 'true';
    if (!verified || !email || !allowedEmails.includes(email)) {
      log({ stage: 'google_token_verify', ok: false, reason: 'user_not_allowlisted' });
      return { ok: false, status: 403, error: 'Forbidden' };
    }

    pruneBounded(cache);
    const ttlMs = Math.min(expMs - Date.now(), 5 * 60_000);
    cache.set(cacheKey, { email, scope: info.scope, expiresAt: Date.now() + ttlMs });
    log({ stage: 'google_token_verify', ok: true });
    return { ok: true, email, scope: info.scope };
  };
}
