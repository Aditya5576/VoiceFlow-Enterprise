import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, readFile, stat} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';

const normalDataFile=path.resolve('data/requests.json');
const normalBefore=await readOptional(normalDataFile);
const testDataDir=await mkdtemp(path.join(tmpdir(),'voiceflow-m1-'));
process.env.VFE_DATA_DIR=testDataDir;
const {validate,submit,server,dbFile}=await import('../server.js');

async function readOptional(file){try{return await readFile(file)}catch(e){if(e.code==='ENOENT')return null;throw e}}
test.after(async()=>{await new Promise(resolve=>server.listening?server.close(resolve):resolve());await rm(testDataDir,{recursive:true,force:true})});
test.afterEach(async()=>{assert.deepEqual(await readOptional(normalDataFile),normalBefore,'tests must not modify normal application storage')});

const good={dealerName:'Sunrise Traders',city:'Pune',taxIdentifier:'demo-gst-001',confirmed:true,confirmationVersion:1,draftVersion:1,requestKey:'stable-1'};
test('test storage is unique and separate from application storage',async()=>{assert.notEqual(path.dirname(dbFile),path.resolve('data'));const after=await readOptional(normalDataFile);assert.equal(after===null&&normalBefore===null?0:Buffer.compare(after,normalBefore),0)});
test('validation rejects missing and invalid fields',()=>{assert.deepEqual(Object.keys(validate({})).sort(),['city','dealerName','taxIdentifier']);assert.ok(validate({...good,taxIdentifier:'GST-1'}).taxIdentifier)});
test('unconfirmed and stale drafts write nothing',async()=>{assert.equal((await submit({...good,confirmed:false})).status,409);assert.equal((await submit({...good,confirmationVersion:1,draftVersion:2})).status,409)});
test('confirmed submission is idempotent and changed payload rejected',async()=>{const a=await submit(good),b=await submit(good);assert.equal(a.status,201);assert.equal(b.status,200);assert.equal(a.body.requestId,b.body.requestId);assert.equal((await submit({...good,city:'Mumbai'})).status,409)});
test('concurrent duplicate requests create one row',async()=>{const out=await Promise.all(Array.from({length:8},()=>submit(good)));assert.equal(new Set(out.map(x=>x.body.requestId)).size,1)});
test('new confirmed key receives new id',async()=>{const a=await submit(good),b=await submit({...good,requestKey:'stable-2'});assert.notEqual(a.body.requestId,b.body.requestId)});
test('frontend retry contract keeps key and requires New Request',async()=>{const html=await readFile(new URL('../index.html',import.meta.url),'utf8');assert.match(html,/state\.key/);assert.match(html,/\$\("retryBtn"\)\.onclick=submit/);assert.match(html,/id="newBtn"/);assert.match(html,/localStorage/)});
test('root and API routes ignore query parameters',async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=server.address().port;const root=await fetch(`http://127.0.0.1:${port}/?utm_source=test`);const api=await fetch(`http://127.0.0.1:${port}/api/requests?utm_source=test`);const adapter=await fetch(`http://127.0.0.1:${port}/voice-adapter.js`);assert.equal(root.status,200);assert.equal(api.status,200);assert.equal(adapter.status,200);await new Promise(resolve=>server.close(resolve))});
test('voice adapter defaults to unavailable without simulating AI',async()=>{const {createVoiceAdapter,VOICE_ADAPTER_STATES}=await import('../voice-adapter.js');const adapter=createVoiceAdapter();const status=adapter.getStatus();assert.equal(status.available,false);assert.equal(status.state,VOICE_ADAPTER_STATES.UNAVAILABLE);const conn=await adapter.connect();assert.equal(conn.ok,false)});
test('sanitizeTranscript strips internal control tokens',async()=>{const {sanitizeTranscript}=await import('../voice-adapter.js');assert.equal(sanitizeTranscript('Hello <ctrl46> Sunrise Traders <ctrl12>'), 'Hello Sunrise Traders');assert.equal(sanitizeTranscript('<ctrl46>'), '')});
test('normalizeSpokenTaxId normalizes valid synthetic IDs and rejects guesses',async()=>{const {normalizeSpokenTaxId}=await import('../voice-adapter.js');assert.equal(normalizeSpokenTaxId('demo gst 001'),'DEMO-GST-001');assert.equal(normalizeSpokenTaxId('DEMO-GST-007'),'DEMO-GST-007');assert.equal(normalizeSpokenTaxId('GST-001'),'')});
test('frontend draft lifecycle isolates submitted requests and invalidates stale confirmation',async()=>{const html=await readFile(new URL('../index.html',import.meta.url),'utf8');assert.match(html,/if\s*\(state\.requestId\)\s*\{\s*resetDraftState\(\)/);assert.match(html,/state\.confirmed\s*=\s*false/)});

