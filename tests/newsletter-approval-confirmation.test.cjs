const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const code=fs.readFileSync(require('node:path').join(__dirname,'../netlify/functions/newsletter-approve.js'),'utf8').replace("import {enqueueApproved} from '../lib/newsletter-bridge.mjs';",'').replace('import crypto from "node:crypto";','').replace('import { getStore } from "@netlify/blobs";','').replace('export default async request =>','const handler = async request =>')+'\nmodule.exports=handler;';
const issue='2026-12-16',token='t'.repeat(43),html='<html><body>Test issue</body></html>',sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const initial=()=>({issueDate:issue,approvalRecipient:'synthetic@example.invalid',status:'SENT_FOR_APPROVAL',expiresAt:new Date(Date.now()+86400000).toISOString(),tokenHash:sha(token),htmlHash:sha(html)});
function fixture(options={}){let record=initial(),writes=0,fetches=0;Object.assign(record,options.record||{});const store={getWithMetadata:async()=>options.missing?null:{data:structuredClone(record),etag:'synthetic-etag'},get:async()=>options.missing?null:structuredClone(record),setJSON:async(key,value)=>{writes++;if(options.writeThrows)throw Error('Unavailable');if(!options.ignoreWrite)record=structuredClone(value);return {modified:true}}};const module={exports:{}};vm.runInNewContext(code,{module,crypto,Buffer,Response,URL,URLSearchParams,Intl,Date,process:{env:{APPROVAL_RECIPIENT:'synthetic@example.invalid'}},console:{error:()=>{}},getStore:()=>store,fetch:async url=>{assert.equal(new URL(url).origin,'https://approval.example.invalid');fetches++;return new Response(options.changed?'changed':html,{status:options.htmlMissing?404:200})}});return{handler:module.exports,get record(){return record},get writes(){return writes},get fetches(){return fetches}}}
function request(method='GET',fields={},headers={}){const base='https://approval.example.invalid/.netlify/functions/newsletter-approve';return method==='GET'||method==='HEAD'?new Request(base+'?'+new URLSearchParams({issue,token,...fields}),{method}):new Request(base,{method,headers:{origin:'https://approval.example.invalid','content-type':'application/x-www-form-urlencoded',...headers},body:new URLSearchParams({issue,token,htmlHash:sha(html),action:'approve',...fields})})}
let total=0;async function test(name,fn){await fn();total++;console.log('PASS '+name)}
(async()=>{
 await test('GET previews and scanner repetition never approve',async()=>{const f=fixture();for(let n=0;n<3;n++){const r=await f.handler(request());assert.equal(r.status,200);assert.match(await r.text(),/form method="post"/);assert.match(r.headers.get('content-security-policy'),/form-action 'self'/);assert.equal(r.headers.get('referrer-policy'),'no-referrer')}assert.equal(f.writes,0);assert.equal(f.record.status,'SENT_FOR_APPROVAL')});
 await test('explicit POST approves unchanged content and verifies persistence',async()=>{const f=fixture();assert.equal((await f.handler(request('POST'))).status,200);assert.equal(f.writes,1);assert.equal(f.record.status,'APPROVED');assert.ok(f.record.approvedAt);assert.equal((await f.handler(request('POST'))).status,409);assert.equal(f.writes,1)});
 for(const [name,method,fields,headers,options,status] of [
  ['HEAD cannot approve','HEAD',{}, {},{},405],
  ['cross-origin POST refused','POST',{}, {origin:'https://evil.invalid'},{},403],
  ['missing Origin refused','POST',{}, {origin:''},{},403],
  ['wrong content type refused','POST',{}, {'content-type':'application/json'},{},415],
  ['explicit confirmation required','POST',{action:''},{},{},400],
  ['invalid token refused','POST',{token:'x'.repeat(43)},{},{},403],
  ['stale preview refused','POST',{htmlHash:'f'.repeat(64)},{},{},409],
  ['changed deployed HTML refused','POST',{}, {},{changed:true},409],
  ['missing deployed HTML refused','POST',{}, {},{htmlMissing:true},404],
  ['expired token refused','POST',{}, {},{record:{expiresAt:'2020-01-01T00:00:00Z'}},410],
  ['missing record refused','POST',{}, {},{missing:true},404],
  ['wrong configured owner refused','POST',{}, {},{record:{approvalRecipient:'other@example.invalid'}},400],
  ['wrong issue binding refused','POST',{}, {},{record:{issueDate:'2026-12-15'}},400],
  ['oversized confirmation refused','POST',{extra:'x'.repeat(9000)},{},{},413],
 ])await test(name,async()=>{const f=fixture(options);assert.equal((await f.handler(request(method,fields,headers))).status,status);assert.equal(f.writes,0)});
 for(const options of [{ignoreWrite:true},{writeThrows:true}])await test('persistence failure cannot report approval success',async()=>{const f=fixture(options);const r=await f.handler(request('POST'));assert.equal(r.status,500);assert.equal(f.record.status,'SENT_FOR_APPROVAL')});
 console.log(`${total} tests passed; no network, real approvals, or emails.`);
})().catch(e=>{console.error(e);process.exitCode=1});
