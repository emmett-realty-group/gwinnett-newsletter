import crypto from 'node:crypto';
export async function crmCall(input){
 const secret=process.env.NEWSLETTER_BRIDGE_SECRET;if(!secret)throw new Error('Newsletter bridge is not configured');
 const body=JSON.stringify(input),time=String(Date.now()),signature=crypto.createHmac('sha256',secret).update(time+'.'+body).digest('hex');
 const r=await fetch('https://erg-secure-sign-danny.dannyemmett.chatgpt.site/newsletter-bridge',{method:'POST',headers:{'Content-Type':'application/json','X-Newsletter-Timestamp':time,'X-Newsletter-Signature':signature},body,signal:AbortSignal.timeout(22000)});
 if(!r.ok)throw new Error('CRM handoff unavailable ('+r.status+')');return await r.json();
}
export async function enqueueApproved(record,html){
 if(record.status!=='APPROVED'||record.autoDelivery!==true||Date.parse(record.approvedAt)<Date.parse(process.env.NEWSLETTER_ACTIVATED_AT||''))throw new Error('Automatic delivery has not been authorized');
 if(crypto.createHash('sha256').update(html).digest('hex')!==record.htmlHash)throw new Error('Approved content changed');
 return crmCall({action:'enqueue',issueDate:record.issueDate,subject:record.subject,htmlHash:record.htmlHash,approvedAt:record.approvedAt,html});
}
