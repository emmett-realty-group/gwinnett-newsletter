import crypto from 'node:crypto';
import {getStore} from '@netlify/blobs';
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
export default async request=>{
 if(request.method!=='POST')return json({error:'Method not allowed'},405);
 const secret=process.env.NEWSLETTER_BRIDGE_SECRET,raw=await request.text(),time=request.headers.get('X-Newsletter-Timestamp')||'',sig=request.headers.get('X-Newsletter-Signature')||'';
 if(raw.length>250000)return json({error:'Too large'},413);
 if(!secret||!/^\d{13}$/.test(time)||Math.abs(Date.now()-Number(time))>300000||!/^[a-f0-9]{64}$/.test(sig))return json({error:'Unauthorized'},403);
 const expected=crypto.createHmac('sha256',secret).update(time+'.'+raw).digest();if(!crypto.timingSafeEqual(expected,Buffer.from(sig,'hex')))return json({error:'Unauthorized'},403);
 try{
  const input=JSON.parse(raw),{issueDate,html,htmlHash}=input;
  if(!process.env.APPROVAL_RECIPIENT||input.verifierPassed!==true||!/^\d{4}-\d{2}-\d{2}$/.test(issueDate||'')||issueDate<new Date().toISOString().slice(0,10)||typeof html!=='string'||html.length>220000||!/^<!doctype html/i.test(html.trim())||!/<\/body>/i.test(html)||/<(?:script|iframe|form|object|embed)\b|\son\w+\s*=|javascript:/i.test(html)||crypto.createHash('sha256').update(html).digest('hex')!==htmlHash)return json({error:'Invalid verified issue'},400);
  const store=getStore({name:'newsletter-approvals',consistency:'strong'}),snapshot=await store.getWithMetadata(issueDate,{type:'json',consistency:'strong'}),previous=snapshot?.data;
  if(previous?.status==='APPROVED')return json({error:'Issue already approved; no replacement permitted'},409);
  const token=crypto.createHmac('sha256',secret).update('approval-v2:'+issueDate+':'+htmlHash).digest('base64url'),htmlKey='html:'+issueDate+':'+htmlHash,now=new Date().toISOString();
  await store.set(htmlKey,html);
  const record={issueDate,subject:String(input.subject||'Around Gwinnett').replace(/[\r\n]/g,' ').slice(0,180),htmlHash,htmlKey,approvalRecipient:process.env.APPROVAL_RECIPIENT,tokenHash:crypto.createHash('sha256').update(token).digest('hex'),status:'SENT_FOR_APPROVAL',autoDelivery:true,preparedAt:now,expiresAt:new Date(Date.now()+7*86400000).toISOString()};
  if(snapshot&&!snapshot.etag)throw new Error('Missing version');
  const written=await store.setJSON(issueDate,record,snapshot?{onlyIfMatch:snapshot.etag}:{onlyIfNew:true});
  if(!written.modified)return json({error:'Issue changed during preparation; retry safely'},409);
  const saved=await store.get(issueDate,{type:'json',consistency:'strong'});
  if(saved?.htmlHash!==htmlHash||saved?.tokenHash!==record.tokenHash||saved?.status!=='SENT_FOR_APPROVAL')throw new Error('Preparation could not be verified');
  return json({approvalUrl:new URL('/.netlify/functions/newsletter-approve?'+new URLSearchParams({issue:issueDate,token}),request.url).href,htmlHash});
 }catch{return json({error:'Preparation unavailable; nothing approved'},503)}
};
