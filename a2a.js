import crypto from 'node:crypto';

/**
 * Gemini Enterprise A2A (Agent2Agent) protocol handler & Agent Card builder.
 * Enforces separate authenticated human approval bound to the exact normalized
 * draft and requestKey before allowing idempotent mock ERP persistence.
 */

const a2aTasks = new Map();
const a2aPendingApprovals = new Map();
const a2aContextDrafts = new Map();
const MAX_STORE = 500;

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

function pruneMap(map) {
  const now = Date.now();
  for (const [k, v] of map) {
    if (v.expiresAt && v.expiresAt <= now) map.delete(k);
  }
  while (map.size >= MAX_STORE) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

export function buildAgentCard(baseUrl = 'https://REPLACE_WITH_PUBLIC_HTTPS_URL', { requireAuth = false, oauth = true, googleOAuth = false } = {}) {
  const cleanBase = String(baseUrl).replace(/\/+$/, '');
  const card = {
    name: 'VoiceFlow Enterprise Dealer Onboarding',
    description:
      'Multilingual (English, Hindi, Hinglish) synthetic dealer onboarding agent with strict draft validation, exact readback, separate authenticated human approval, and idempotent mock ERP persistence.',
    version: '1.0.0',
    protocolVersion: '0.3.0',
    url: `${cleanBase}/a2a`,
    preferredTransport: 'JSONRPC',
    capabilities: {
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: false
    },
    defaultInputModes: ['text/plain', 'application/json'],
    defaultOutputModes: ['application/json', 'text/plain'],
    skills: [
      {
        id: 'dealer_onboarding',
        name: 'Dealer Onboarding Intake & Confirmation',
        description:
          'Collects and validates synthetic dealerName, city, and taxIdentifier (DEMO-GST-XXX), returns an exact normalized draft readback with a human approval link, and persists only after separate authenticated human approval.',
        tags: ['dealer-onboarding', 'synthetic-erp', 'human-in-the-loop'],
        examples: [
          'Onboard dealer Sunrise Traders in Pune with tax ID DEMO-GST-001',
          '{"dealerName":"Sunrise Traders","city":"Pune","taxIdentifier":"DEMO-GST-001"}'
        ]
      }
    ]
  };
  if (requireAuth && googleOAuth) {
    card.securitySchemes = {
      oauth2: {
        type: 'oauth2',
        flows: {
          authorizationCode: {
            authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
            tokenUrl: 'https://oauth2.googleapis.com/token',
            scopes: {
              openid: 'Verify user identity',
              email: 'Verify allowlisted user email'
            }
          }
        }
      }
    };
    card.security = [{ oauth2: ['openid', 'email'] }];
  } else if (requireAuth && oauth) {
    card.securitySchemes = {
      oauth2: {
        type: 'oauth2',
        flows: {
          authorizationCode: {
            authorizationUrl: `${cleanBase}/oauth/authorize`,
            tokenUrl: `${cleanBase}/oauth/token`,
            scopes: {
              'dealer:onboard': 'Collect dealer drafts and submit after separate human approval'
            }
          }
        }
      }
    };
    card.security = [{ oauth2: ['dealer:onboard'] }];
  } else if (requireAuth) {
    card.securitySchemes = { bearerAuth: { type: 'http', scheme: 'bearer' } };
    card.security = [{ bearerAuth: [] }];
  }
  return card;
}

export function extractDealerPayloadFromParts(parts = []) {
  const payload = {};
  let rawText = '';
  for (const part of parts) {
    if (!part || typeof part !== 'object') continue;
    if (part.data && typeof part.data === 'object') {
      Object.assign(payload, part.data);
    }
    const txt = typeof part.text === 'string' ? part.text.trim() : '';
    if (!txt) continue;
    rawText += (rawText ? ' ' : '') + txt;
    if (txt.startsWith('{')) {
      try {
        Object.assign(payload, JSON.parse(txt));
        continue;
      } catch {}
    }
  }
  if (rawText && (!payload.dealerName || !payload.city || !payload.taxIdentifier)) {
    const taxMatch = rawText.match(/\b(DEMO-GST-[A-Z0-9-]+)\b/i);
    if (taxMatch && !payload.taxIdentifier) payload.taxIdentifier = taxMatch[1].toUpperCase();
    const dnMatch = rawText.match(/(?:dealer(?:\s*name)?\s*(?:is|to|:|=|-)\s*|dealer\s+)([A-Za-z0-9 &.'-]{2,60}?)(?=\s*(?:,|;|\bin\b|\bcity\b|\btax|\bdemo-gst|$))/i);
    if (dnMatch && !payload.dealerName) payload.dealerName = dnMatch[1].trim();
    const cityMatch = rawText.match(/(?:city\s*(?:is|to|:|=|-)\s*|\bin\s+)([A-Za-z .-]{2,40}?)(?=\s*(?:,|;|\bwith\b|\btax|\bdemo-gst|$))/i);
    if (cityMatch && !payload.city) payload.city = cityMatch[1].trim();
  }
  return payload;
}

function makeTask(id, state, text, data = null, incomingContextId = '') {
  const parts = [{ kind: 'text', text }];
  if (data) parts.push({ kind: 'data', data });
  const contextId = incomingContextId || `ctx-${id}`;
  const task = {
    kind: 'task',
    id,
    contextId,
    status: {
      state,
      timestamp: new Date().toISOString(),
      message: {
        kind: 'message',
        messageId: `msg-${crypto.randomUUID()}`,
        role: 'agent',
        taskId: id,
        contextId,
        parts
      }
    }
  };
  pruneMap(a2aTasks);
  a2aTasks.set(id, task);
  return task;
}

export function handleApproveGet(requestKey) {
  const rec = a2aPendingApprovals.get(requestKey);
  if (!rec || rec.expiresAt <= Date.now()) {
    return { status: 404, headers: { 'Content-Type': 'text/plain' }, body: 'Approval request not found or expired.' };
  }
  const csrf = crypto.randomBytes(24).toString('hex');
  rec.csrfToken = csrf;
  const d = rec.normalizedDraft;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>VoiceFlow Enterprise — Human Draft Approval</title>
<style>body{font-family:system-ui,sans-serif;background:#f1f5f9;margin:0;padding:24px}main{max-width:480px;margin:32px auto;background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:24px}dl{display:grid;grid-template-columns:130px 1fr;gap:8px;background:#f8fafc;padding:12px;border-radius:8px;border:1px solid #cbd5e1}dt{color:#475569;font-weight:600}dd{margin:0;font-weight:600}label{display:block;font-weight:600;margin:14px 0 4px}input{width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:8px;box-sizing:border-box}button{margin-top:16px;padding:10px 16px;border-radius:8px;border:1px solid #1d4ed8;background:#1d4ed8;color:#fff;font-weight:600;cursor:pointer}</style>
</head><body><main>
<h1 style="font-size:1.15rem;margin-top:0">Approve Dealer Onboarding Draft</h1>
<dl>
<dt>Dealer Name</dt><dd>${escapeHtml(d.dealerName)}</dd>
<dt>City</dt><dd>${escapeHtml(d.city)}</dd>
<dt>Tax ID</dt><dd>${escapeHtml(d.taxIdentifier)}</dd>
<dt>Draft Version</dt><dd>v${rec.draftVersion}</dd>
<dt>Request Key</dt><dd>${escapeHtml(rec.requestKey)}</dd>
</dl>
<form method="POST" action="/approve/${encodeURIComponent(rec.requestKey)}">
<input type="hidden" name="csrf_token" value="${escapeHtml(csrf)}">
<label for="passcode">Owner Approval Passcode</label>
<input id="passcode" name="passcode" type="password" required autocomplete="off">
<button type="submit">Approve Exact Draft</button>
</form></main></body></html>`;
  return { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: html };
}

export async function handleApprovePost(requestKey, rawBody, expectedPasscode, { submit } = {}) {
  const rec = a2aPendingApprovals.get(requestKey);
  if (!rec || rec.expiresAt <= Date.now()) {
    return { status: 404, headers: { 'Content-Type': 'text/plain' }, body: 'Approval request not found or expired.' };
  }
  const params = new URLSearchParams(rawBody);
  const csrf = params.get('csrf_token') || '';
  const passcode = params.get('passcode') || '';
  const expectedCsrf = rec.csrfToken;
  rec.csrfToken = '';
  if (!expectedCsrf || !timingSafeEqualStr(csrf, expectedCsrf)) {
    return { status: 403, headers: { 'Content-Type': 'text/plain' }, body: 'Invalid CSRF token.' };
  }
  if (!expectedPasscode || !timingSafeEqualStr(passcode, expectedPasscode)) {
    return { status: 403, headers: { 'Content-Type': 'text/plain' }, body: 'Invalid owner passcode.' };
  }
  rec.approved = true;
  let savedId = '';
  if (typeof submit === 'function') {
    const out = await submit({
      ...rec.normalizedDraft,
      draftVersion: rec.draftVersion,
      confirmationVersion: rec.draftVersion,
      confirmed: true,
      requestKey: rec.requestKey
    });
    if (out.status < 400) savedId = out.body?.requestId || '';
  }
  return {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    body: `<!doctype html><html><body style="font-family:system-ui,sans-serif;padding:32px"><h2>Draft Approved</h2><p>Exact draft for <strong>${escapeHtml(rec.normalizedDraft.dealerName)}</strong> (${escapeHtml(rec.requestKey)}) is approved${savedId ? ` and saved as <code>${escapeHtml(savedId)}</code>` : ''}. You may return to Gemini Enterprise and send the confirmation retry.</p></body></html>`
  };
}

export async function handleA2aJsonRpc(rpc, { validate, normalized, submit, publicBaseUrl = '', log = () => {} }) {
  if (!rpc || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') {
    return { status: 400, body: { jsonrpc: '2.0', id: rpc?.id ?? null, error: { code: -32600, message: 'Invalid JSON-RPC 2.0 Request' } } };
  }
  const id = rpc.id ?? null;

  if (rpc.method === 'tasks/get' || rpc.method === 'GetTask') {
    const taskId = rpc.params?.id;
    const task = taskId ? a2aTasks.get(taskId) : null;
    if (!task) {
      return { status: 200, body: { jsonrpc: '2.0', id, error: { code: -32001, message: 'Task not found' } } };
    }
    return { status: 200, body: { jsonrpc: '2.0', id, result: task } };
  }

  if (rpc.method !== 'message/send' && rpc.method !== 'SendMessage') {
    return { status: 200, body: { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${rpc.method}` } } };
  }

  const incomingTaskId = rpc.params?.taskId || rpc.params?.message?.taskId || '';
  const incomingContextId = rpc.params?.message?.contextId || rpc.params?.contextId || '';
  const taskId = incomingTaskId || `a2a-${crypto.randomUUID()}`;
  const stateKey = incomingContextId || incomingTaskId || '';
  const parts = rpc.params?.message?.parts || [];
  const extracted = extractDealerPayloadFromParts(parts);

  pruneMap(a2aContextDrafts);
  const existingCtx = stateKey ? a2aContextDrafts.get(stateKey) : null;
  const hasNewFields = Boolean(extracted.dealerName || extracted.city || extracted.taxIdentifier);
  const merged = {
    ...(existingCtx && !existingCtx.completed ? existingCtx.draft : {}),
    ...extracted
  };

  log({
    stage: 'a2a_message',
    method: rpc.method,
    hasTaskId: Boolean(incomingTaskId),
    hasContextId: Boolean(incomingContextId),
    partKinds: parts.map((p) => p?.kind || (p?.data ? 'data' : p?.text ? 'text' : 'unknown')),
    extractedKeys: Object.keys(extracted),
    hasCtxDraft: Boolean(existingCtx && !existingCtx.completed)
  });

  const errors = validate(merged);
  if (Object.keys(errors).length) {
    if (stateKey && hasNewFields) {
      a2aContextDrafts.set(stateKey, {
        draft: { dealerName: merged.dealerName || '', city: merged.city || '', taxIdentifier: merged.taxIdentifier || '' },
        draftVersion: (existingCtx?.draftVersion || 0) + 1,
        requestKey: '',
        completed: false,
        expiresAt: Date.now() + 10 * 60_000
      });
    }
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: makeTask(
          taskId,
          'input-required',
          `Missing or invalid dealer details: ${Object.entries(errors).map(([k, v]) => `${k} (${v})`).join(', ')}. Please provide synthetic dealerName, city, and taxIdentifier (DEMO-GST-XXX).`,
          { errors, draft: merged },
          incomingContextId
        )
      }
    };
  }

  const cleanDraft = normalized(merged);
  const payloadHash = JSON.stringify(cleanDraft);
  const ctxChanged = Boolean(existingCtx && !existingCtx.completed && existingCtx.payload !== payloadHash);
  const draftVersion = Number(extracted.draftVersion) || (existingCtx && !existingCtx.completed ? (ctxChanged ? existingCtx.draftVersion + 1 : existingCtx.draftVersion) : 1);
  const requestKey = extracted.requestKey ? String(extracted.requestKey) : (!ctxChanged && existingCtx && !existingCtx.completed ? existingCtx.requestKey : '');

  const pending = requestKey ? a2aPendingApprovals.get(requestKey) : null;
  const humanApproved =
    Boolean(pending) &&
    pending.expiresAt > Date.now() &&
    pending.approved === true &&
    pending.payload === payloadHash &&
    pending.draftVersion === draftVersion;

  // Never trust AI-supplied confirmed:true or UI text like "Action Confirmed" without separate authenticated human approval.
  if (!humanApproved) {
    const key = requestKey && !pending ? requestKey : (pending && pending.payload === payloadHash && pending.draftVersion === draftVersion ? pending.requestKey : `a2a-key-${crypto.randomUUID()}`);
    if (!pending || pending.payload !== payloadHash || pending.draftVersion !== draftVersion || pending.expiresAt <= Date.now()) {
      pruneMap(a2aPendingApprovals);
      a2aPendingApprovals.set(key, {
        requestKey: key,
        normalizedDraft: cleanDraft,
        payload: payloadHash,
        draftVersion,
        approved: false,
        csrfToken: '',
        expiresAt: Date.now() + 10 * 60_000
      });
    }
    if (stateKey) {
      a2aContextDrafts.set(stateKey, {
        draft: cleanDraft,
        payload: payloadHash,
        draftVersion,
        requestKey: key,
        completed: false,
        expiresAt: Date.now() + 10 * 60_000
      });
    }
    const cleanBase = String(publicBaseUrl || '').replace(/\/+$/, '');
    const approveUrl = cleanBase ? `${cleanBase}/approve/${encodeURIComponent(key)}` : `/approve/${encodeURIComponent(key)}`;
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: makeTask(
          taskId,
          'input-required',
          `Draft readback awaiting separate authenticated human approval: Dealer Name="${cleanDraft.dealerName}", City="${cleanDraft.city}", Tax ID="${cleanDraft.taxIdentifier}" (v${draftVersion}). Owner must approve at ${approveUrl} before sending requestKey="${key}".`,
          {
            requiresHumanApproval: true,
            approvalUrl: approveUrl,
            draftVersion,
            requestKey: key,
            normalizedDraft: cleanDraft
          },
          incomingContextId
        )
      }
    };
  }

  const out = await submit({
    ...cleanDraft,
    draftVersion,
    confirmationVersion: draftVersion,
    confirmed: true,
    requestKey: pending.requestKey
  });
  if (out.status >= 400) {
    return {
      status: 200,
      body: {
        jsonrpc: '2.0',
        id,
        result: makeTask(taskId, 'failed', out.body?.error || 'Submission rejected', out.body, incomingContextId)
      }
    };
  }
  if (stateKey) {
    a2aContextDrafts.delete(stateKey);
  }
  return {
    status: 200,
    body: {
      jsonrpc: '2.0',
      id,
      result: makeTask(
        taskId,
        'completed',
        `Dealer onboarding saved (${out.body.requestId}): ${out.body.details.dealerName}, ${out.body.details.city}, ${out.body.details.taxIdentifier}.`,
        out.body,
        incomingContextId
      )
    }
  };
}
