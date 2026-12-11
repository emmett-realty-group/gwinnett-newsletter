"use strict";
// Claim BEFORE SMTP. Claims never expire: ambiguous delivery requires human reconciliation.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

async function claimDelivery({ root, issueDate, mode, revision = "", env = process.env, request = fetch }) {
  const id = crypto.createHash("sha256").update(`${issueDate}:${mode}:${revision}`).digest("hex");
  const file = `data/email-delivery-ledger/${id}.json`;
  const record = { issueDate, mode, revision, status: "CLAIMED", claimedAt: new Date().toISOString() };
  if (env.GITHUB_ACTIONS === "true") {
    if (!env.GITHUB_TOKEN || !env.GITHUB_REPOSITORY || !env.GITHUB_REF_NAME) throw new Error("Cloud email ledger configuration missing; no email sent.");
    const url = `https://api.github.com/repos/${env.GITHUB_REPOSITORY}/contents/${file}`;
    const headers = { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" };
    const read = await request(`${url}?ref=${encodeURIComponent(env.GITHUB_REF_NAME)}`, { headers, signal: AbortSignal.timeout(20000) });
    if (read.ok) return null;
    if (read.status !== 404) throw new Error(`Email ledger read failed (${read.status}); no email sent.`);
    async function write(value, sha) {
      const response = await request(url, { method: "PUT", headers, signal: AbortSignal.timeout(20000), body: JSON.stringify({ message: `Record newsletter ${value.status.toLowerCase()}`, branch: env.GITHUB_REF_NAME, content: Buffer.from(JSON.stringify(value, null, 2) + "\n").toString("base64"), ...(sha ? { sha } : {}) }) });
      return response;
    }
    const created = await write(record);
    if ([409, 422].includes(created.status)) return null; // Another runner won; never send.
    if (!created.ok) throw new Error(`Email claim failed (${created.status}); no email sent.`);
    const sha = (await created.json()).content?.sha;
    if (!sha) throw new Error("Email claim receipt missing; no email sent.");
    return { async accepted() {
      const response = await write({ ...record, status: "SMTP_ACCEPTED", acceptedAt: new Date().toISOString() }, sha);
      if (!response.ok) throw new Error("SMTP accepted email, but ledger update failed. Claim retained; do not resend.");
    } };
  }
  const target = path.join(root, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  try { fs.writeFileSync(target, JSON.stringify(record, null, 2), { encoding: "utf8", flag: "wx" }); }
  catch (error) { if (error.code === "EEXIST") return null; throw error; }
  return { async accepted() { fs.writeFileSync(target, JSON.stringify({ ...record, status: "SMTP_ACCEPTED", acceptedAt: new Date().toISOString() }, null, 2), "utf8"); } };
}
module.exports = { claimDelivery };
