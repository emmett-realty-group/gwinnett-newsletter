"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { claimDelivery } = require("./lib/email-ledger");
function fixture() {
  const records = new Map(); let counter = 0; let failFinish = false;
  const env = { GITHUB_ACTIONS: "true", GITHUB_TOKEN: "fake", GITHUB_REPOSITORY: "test/test", GITHUB_REF_NAME: "main" };
  const request = async (url, options) => {
    const key = url.split("?")[0]; const existing = records.get(key);
    if (!options.method) return new Response(JSON.stringify(existing || {}), { status: existing ? 200 : 404 });
    const body = JSON.parse(options.body);
    if (body.sha && failFinish) return new Response("", { status: 503 });
    if ((existing && body.sha !== existing.sha) || (!existing && body.sha)) return new Response("", { status: 409 });
    const record = { sha: String(++counter), value: JSON.parse(Buffer.from(body.content, "base64").toString()) };
    records.set(key, record); return Response.json({ content: { sha: record.sha } });
  };
  return { env, request, records, failFinish() { failFinish = true; } };
}
const base = { root: ".", issueDate: "2026-12-16", mode: "failure" };
test("concurrent cloud senders get exactly one durable claim", async () => {
  const f = fixture(); const claims = await Promise.all(Array.from({ length: 12 }, () => claimDelivery({ ...base, ...f })));
  assert.equal(claims.filter(Boolean).length, 1);
  assert.equal([...f.records.values()][0].value.status, "CLAIMED");
  await claims.find(Boolean).accepted();
  assert.equal([...f.records.values()][0].value.status, "SMTP_ACCEPTED");
  assert.equal(await claimDelivery({ ...base, ...f }), null);
});
test("crash or ambiguous SMTP delivery never ages into retry", async () => {
  const f = fixture(); await claimDelivery({ ...base, ...f });
  assert.equal(await claimDelivery({ ...base, ...f }), null);
});
test("accepted email with failed receipt write remains held", async () => {
  const f = fixture(); const claim = await claimDelivery({ ...base, ...f }); f.failFinish();
  await assert.rejects(claim.accepted(), /do not resend/);
  assert.equal(await claimDelivery({ ...base, ...f }), null);
});
test("cloud read outage, missing token and uncertain claim writes fail closed", async () => {
  await assert.rejects(claimDelivery({ ...base, env: { GITHUB_ACTIONS: "true" } }), /configuration/);
  await assert.rejects(claimDelivery({ ...base, ...fixture(), request: async () => new Response("", { status: 503 }) }), /read failed/);
  const f = fixture(); let call = 0;
  await assert.rejects(claimDelivery({ ...base, ...f, request: async (...args) => { const r = await f.request(...args); if (++call === 2) throw new Error("connection lost after commit"); return r; } }), /connection lost/);
  assert.equal(await claimDelivery({ ...base, ...f }), null);
});
test("local processes use exclusive files and dry test has no network", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "newsletter-ledger-"));
  try {
    const args = { ...base, root, env: {} };
    const claims = await Promise.all([claimDelivery(args), claimDelivery(args)]);
    assert.equal(claims.filter(Boolean).length, 1); await claims.find(Boolean).accepted();
    assert.equal(await claimDelivery(args), null);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test("workflow retains failed reports, shares lock, and cannot send on push", () => {
  for (const file of ["newsletter-monday.yml", "newsletter-sunday.yml"]) {
    const text = fs.readFileSync(path.join(__dirname, "..", ".github", "workflows", file), "utf8");
    assert.match(text, /group: newsletter-pipeline/); assert.match(text, /if: always\(\)/);
    assert.match(text, /GITHUB_TOKEN: \$\{\{ github.token \}\}/); assert.doesNotMatch(text, /^\s+push:/m);
    assert.match(text, /git add -f data\/newsletter-reports/);
  }
});
