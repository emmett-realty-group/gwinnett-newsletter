"use strict";
const crypto=require('crypto'),fs=require('fs');
async function prepareCrmApproval(report){
 const secret=process.env.NEWSLETTER_BRIDGE_SECRET,url=process.env.NEWSLETTER_PREPARE_URL;
 if(!secret||!url||new URL(url).protocol!=='https:')throw new Error('Automatic newsletter approval is not configured; nothing sent.');
 const html=fs.readFileSync(report.attachmentPath,'utf8'),htmlHash=crypto.createHash('sha256').update(html).digest('hex');
 if(report.verifierPassed!==true||htmlHash!==report.htmlSha256)throw new Error('Newsletter must pass verification before approval preparation');
 const body=JSON.stringify({issueDate:report.issueIsoDate,subject:report.emailSubject,html,htmlHash,verifierPassed:true}),time=String(Date.now()),signature=crypto.createHmac('sha256',secret).update(time+'.'+body).digest('hex');
 const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-Newsletter-Timestamp':time,'X-Newsletter-Signature':signature},body,signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw new Error('Approval preparation failed ('+r.status+'); nothing sent.');
 const result=await r.json();if(result.htmlHash!==htmlHash||new URL(result.approvalUrl).origin!==new URL(url).origin)throw new Error('Approval receipt mismatch');return result.approvalUrl;
}
module.exports={prepareCrmApproval};
