import http from 'node:http';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const root = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.VFE_DATA_DIR ? path.resolve(process.env.VFE_DATA_DIR) : path.join(root, 'data'); const dbFile = path.join(dataDir, 'requests.json');
let writeQueue = Promise.resolve();
async function load(){ try{return JSON.parse(await readFile(dbFile,'utf8'))}catch(e){if(e.code==='ENOENT')return [];throw e} }
function validate(d){ const errors={}; for(const k of ['dealerName','city','taxIdentifier']) if(typeof d?.[k]!=='string'||!d[k].trim()) errors[k]='Required'; if(d?.taxIdentifier&&!/^DEMO-GST-[A-Z0-9-]+$/i.test(d.taxIdentifier.trim())) errors.taxIdentifier='Use synthetic format DEMO-GST-001'; return errors }
function normalized(d){return {dealerName:d.dealerName.trim(),city:d.city.trim(),taxIdentifier:d.taxIdentifier.trim().toUpperCase()}}
async function persist(rows){await mkdir(dataDir,{recursive:true}); const tmp=dbFile+'.tmp'; await writeFile(tmp,JSON.stringify(rows,null,2)); await rename(tmp,dbFile)}
async function submit(body){ const errors=validate(body); if(Object.keys(errors).length)return {status:400,body:{errors}}; const d=normalized(body); if(!body.confirmed||body.confirmationVersion!==body.draftVersion)return {status:409,body:{error:'Explicit confirmation is required for this draft version'}}; const key=String(body.requestKey||''); if(!key)return {status:400,body:{error:'requestKey is required'}}; return writeQueue=writeQueue.then(async()=>{const rows=await load();const payload=JSON.stringify(d);const old=rows.find(r=>r.requestKey===key);if(old){if(old.payload!==payload)return {status:409,body:{error:'Request key already used with different details'}};return {status:200,body:old}} const row={requestId:'VFE-'+crypto.randomUUID(),requestKey:key,payload,details:d,createdAt:new Date().toISOString()};rows.push(row);await persist(rows);return {status:201,body:row}})}
const server=http.createServer(async(req,res)=>{const pathname=new URL(req.url,'http://127.0.0.1').pathname;res.setHeader('Access-Control-Allow-Origin','*');if(req.method==='OPTIONS'){res.writeHead(204);return res.end()} if(pathname==='/api/requests'&&req.method==='GET'){const rows=await load();res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({count:rows.length,requests:rows}))} if(pathname==='/api/requests'&&req.method==='POST'){let raw='';req.on('data',c=>raw+=c);req.on('end',async()=>{try{const out=await submit(JSON.parse(raw));res.writeHead(out.status,{'Content-Type':'application/json'});res.end(JSON.stringify(out.body))}catch(e){res.writeHead(400);res.end(JSON.stringify({error:'Invalid JSON'}))}});return} if(pathname==='/'||pathname==='/index.html'){res.writeHead(200,{'Content-Type':'text/html'});return res.end(await readFile(path.join(root,'index.html')))}res.writeHead(404);res.end('Not found')});
if(process.argv[1]===fileURLToPath(import.meta.url))server.listen(5173,'127.0.0.1',()=>console.log('VoiceFlow Enterprise: http://127.0.0.1:5173'));
export { server, validate, normalized, submit, dbFile };
