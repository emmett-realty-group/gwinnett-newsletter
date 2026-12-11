import {enqueueApproved} from '../lib/newsletter-bridge.mjs';
import crypto from "node:crypto";
import { getStore } from "@netlify/blobs";

const STORE = "newsletter-approvals";
const sha256 = value => crypto.createHash("sha256").update(value).digest("hex");
const safeEqual = (left, right) => {
  const a = Buffer.from(String(left || ""), "hex");
  const b = Buffer.from(String(right || ""), "hex");
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
};
const escapeHtml = value => String(value || "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const page = (status, title, body) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head><body style="margin:0;background:#eef4f7;font-family:Arial,Helvetica,sans-serif;color:#17324d;"><main style="max-width:560px;margin:48px auto;padding:32px 24px;background:#fff;border-top:6px solid #f3c44e;box-shadow:0 4px 20px rgba(23,50,77,.12);"><h1 style="margin:0 0 18px;font-size:30px;">${escapeHtml(title)}</h1>${body}</main></body></html>`, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store, max-age=0", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" } });
const errorPage = (code, message) => page(code, "Approval Not Completed", `<p style="font-size:17px;line-height:1.6;">${escapeHtml(message)}</p>`);
const issueLabel = iso => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

export default async request => {
  if (!["GET", "POST"].includes(request.method)) return errorPage(405, "Open the approval link and use its confirmation button.");
  const requestUrl = new URL(request.url);
  let input = requestUrl.searchParams;
  if (request.method === "POST") {
    if (request.headers.get("origin") !== requestUrl.origin) return errorPage(403, "Approval must be confirmed from this website.");
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/x-www-form-urlencoded") return errorPage(415, "Use the approval confirmation form.");
    const reader = request.body?.getReader();
    if (!reader) return errorPage(400, "The confirmation form is missing.");
    let bytes = 0;
    const chunks = [];
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > 8192) { await reader.cancel(); return errorPage(413, "The confirmation form is too large."); }
      chunks.push(Buffer.from(part.value));
    }
    input = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
    if (input.get("action") !== "approve") return errorPage(400, "Confirm using the Approve newsletter button.");
  }
  const issue = input.get("issue");
  const token = input.get("token");
  if (!process.env.APPROVAL_RECIPIENT) return errorPage(500, "Approval configuration is missing. Please contact the newsletter administrator.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(issue || "") || !/^[A-Za-z0-9_-]{32,256}$/.test(token || "")) return errorPage(400, "The approval link is incomplete or has an invalid issue date.");
  try {
    const store = getStore({ name: STORE, consistency: "strong" });
    const snapshot = await store.getWithMetadata(issue, { type: "json", consistency: "strong" });
    const record = snapshot?.data;
    if (!record) return errorPage(404, "No approval record was found for this issue.");
    if (record.issueDate !== issue) return errorPage(400, "This approval link does not match the requested issue.");
    if (record.approvalRecipient !== process.env.APPROVAL_RECIPIENT) return errorPage(400, "This approval link does not match the configured approver.");
    if (record.status !== "SENT_FOR_APPROVAL") return errorPage(409, record.status === "APPROVED" ? "This approval token has already been used." : "This issue is not awaiting approval.");
    if (!record.expiresAt || Date.now() >= Date.parse(record.expiresAt)) return errorPage(410, "This approval token has expired. Please generate a fresh approval email.");
    if (!safeEqual(sha256(token), record.tokenHash)) return errorPage(403, "The approval token is invalid.");
    const htmlResponse = record.htmlKey ? new Response(await store.get(record.htmlKey, {type:"text",consistency:"strong"}) || "", {status:200}) : await fetch(new URL(`/gwinnett-and-beyond-${encodeURIComponent(issue)}.html`, requestUrl.origin), { headers: { "cache-control": "no-cache" } });
    if (!htmlResponse.ok) return errorPage(404, "The newsletter HTML for this issue is missing.");
    const htmlBytes = Buffer.from(await htmlResponse.arrayBuffer());
    const deployedHash = sha256(htmlBytes);
    if (!safeEqual(deployedHash, record.htmlHash)) return errorPage(409, "The newsletter HTML changed after the approval email was generated. Please generate a fresh approval email.");
    if (request.method === "GET" && input.get("view") === "issue") return new Response(htmlBytes, {headers:{"content-type":"text/html;charset=utf-8","cache-control":"no-store","referrer-policy":"no-referrer","content-security-policy":"default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"}});
    if (request.method === "GET") {
      return page(200, "Review Newsletter Approval", `<p>Review the ${escapeHtml(issueLabel(issue))} issue before approving it.</p><p><a href="${escapeHtml(requestUrl.pathname+'?'+new URLSearchParams({issue,token,view:'issue'}))}" target="_blank" rel="noopener noreferrer">View the newsletter</a></p><form method="post" action="${escapeHtml(requestUrl.pathname)}"><input type="hidden" name="issue" value="${escapeHtml(issue)}"><input type="hidden" name="token" value="${escapeHtml(token)}"><input type="hidden" name="htmlHash" value="${escapeHtml(record.htmlHash)}"><input type="hidden" name="action" value="approve"><button type="submit">Approve newsletter</button></form><p>Opening this link does not approve or send the newsletter. After you approve, ERG CRM automatically emails active contacts who have email permission, excluding opt-outs. Your mailing address and a personal unsubscribe link are added to each copy.</p>`);
    }
    if (!safeEqual(input.get("htmlHash"), record.htmlHash)) return errorPage(409, "The preview changed. Open your approval link again and review the current newsletter.");
    const approvedAt = new Date().toISOString();
    if (!snapshot.etag) return errorPage(503, "Approval could not be locked. Please try again.");
    const written = await store.setJSON(issue, { ...record, status: "APPROVED", approvedAt }, {onlyIfMatch:snapshot.etag});
    if (!written.modified) return errorPage(409, "This issue changed or was approved in another window. Open the approval link again.");
    const persisted = await store.get(issue, { type: "json", consistency: "strong" });
    if (!persisted || persisted.status !== "APPROVED" || persisted.approvedAt !== approvedAt || persisted.htmlHash !== record.htmlHash || persisted.tokenHash !== record.tokenHash || persisted.issueDate !== issue) return errorPage(500, "Approval could not be persisted. Please try again or contact the newsletter administrator.");
    let delivery = "This issue is approved and ready for handoff when you choose.";
    if (persisted.autoDelivery === true) {
      delivery = "Approved. Automatic CRM delivery is pending; it will retry the handoff without duplicating recipients.";
      try {const queued=await enqueueApproved(persisted,htmlBytes.toString('utf8'));const count=queued.issues?.find(i=>i.issue_date===issue)?.recipients||0;await store.setJSON(issue,{...persisted,crmQueuedAt:new Date().toISOString(),recipientCount:count});delivery=`Approved and queued for ${count} eligible recipients. Delivery runs automatically. View progress or pause in ERG CRM Campaigns.`;}catch{console.error('CRM newsletter handoff pending for '+issue);}
    }
    return page(200, "Newsletter Approved", `<p style="font-size:18px;line-height:1.6;"><strong>Issue date:</strong> ${escapeHtml(issueLabel(issue))}<br><strong>Status:</strong> APPROVED<br><strong>Approved:</strong> ${escapeHtml(new Date(approvedAt).toLocaleString("en-US", { timeZone: "America/New_York", timeZoneName: "short" }))}</p><p style="font-size:17px;line-height:1.6;">${escapeHtml(delivery)}</p>`);
  } catch (error) {
    console.error("Newsletter approval storage failure", { name: error.name });
    return errorPage(500, "Approval status could not be verified. Check the current issue status before trying again.");
  }
};
