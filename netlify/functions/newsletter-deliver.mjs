import {getStore} from '@netlify/blobs';
import {crmCall,enqueueApproved} from '../lib/newsletter-bridge.mjs';
export const config={schedule:'* * * * *'};
export default async()=>{
 const store=getStore({name:'newsletter-approvals',consistency:'strong'}),today=new Date().toISOString().slice(0,10);
 // Only scan future/current dates; historic approvals never become sends.
 const dates=Array.from({length:16},(_,day)=>new Date(Date.now()+day*86400000).toISOString().slice(0,10));
 const records=await Promise.all(dates.map(issue=>store.get(issue,{type:'json',consistency:'strong'})));
 for(let day=0;day<dates.length;day++){
  const issue=dates[day],record=records[day];
  if(record?.status!=='APPROVED'||!record.autoDelivery||record.crmQueuedAt||!record.htmlKey||Date.parse(record.approvedAt)<Date.parse(process.env.NEWSLETTER_ACTIVATED_AT||''))continue;
  try{const html=await store.get(record.htmlKey,{type:'text',consistency:'strong'});if(!html)continue;const queued=await enqueueApproved(record,html);await store.setJSON(issue,{...record,crmQueuedAt:new Date().toISOString(),recipientCount:queued.issues?.find(i=>i.issue_date===issue)?.recipients||0});}catch{console.error('Newsletter handoff pending for '+issue);}
  return Response.json({ok:true,handoffChecked:true});
 }
 const result=await crmCall({action:'process'});
 return Response.json({ok:true,date:today,...result});
};
