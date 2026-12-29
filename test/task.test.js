import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runTask } from "../src/task.js";

const reply = (status, body) => new Response(JSON.stringify(body), { status });
const fake = (...replies) => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, ...init, body: init.body && JSON.parse(init.body) });
    const next = replies.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  return { calls, fetchImpl };
};
const base = { apiKey: "aut_FAKE", goal: "Say hi", idempotencyKey: "github-1", waitMinutes: 1, sleep: async () => {} };

test("starts a task, waits and returns its answer", async () => {
  const { calls, fetchImpl } = fake(reply(202, { jobId: "a/b", status: "running" }), reply(200, { jobId: "a/b", status: "running" }), reply(200, { jobId: "a/b", status: "completed", result: "hi", creditsSpent: 3 }));
  assert.deepEqual(await runTask({ ...base, fetchImpl }), { taskId: "a/b", status: "completed", result: "hi", creditsSpent: 3 });
  assert.deepEqual(calls[0].body, { goal: "Say hi", idempotencyKey: "github-1" });
  assert.equal(calls[1].url, "https://automatio.ai/api/v1/agent/a%2Fb");
  assert.equal(calls[0].redirect, "error");
});

test("a start that failed on the way is repeated with the same key", async () => {
  const { calls, fetchImpl } = fake(new TypeError("fetch failed"), reply(503, {}), reply(202, { jobId: "a", status: "running" }), reply(200, { jobId: "a", status: "completed" }));
  await runTask({ ...base, fetchImpl });
  assert.deepEqual(calls.slice(0, 3).map((c) => c.body.idempotencyKey), ["github-1", "github-1", "github-1"]);
});

test("a refusal is not repeated and says where to fix it", async () => {
  const { calls, fetchImpl } = fake(reply(403, { error: "No agent scope", remedy: { action: "Switch on Agent runs." } }));
  await assert.rejects(runTask({ ...base, fetchImpl }), { message: "No agent scope. Switch on Agent runs." });
  assert.equal(calls.length, 1);
});

test("stops at the time limit and with 0 minutes only starts", async () => {
  let clock = 0;
  const running = () => reply(200, { jobId: "a", status: "running" });
  const slow = fake(running(), running(), running(), running());
  const task = await runTask({ ...base, waitMinutes: 0.2, fetchImpl: slow.fetchImpl, now: () => clock, sleep: async (ms) => { clock += ms; } });
  assert.equal(task.status, "running");
  // The start, then a look at 0, 5 and 10 seconds of the 12 allowed.
  assert.equal(slow.calls.length, 4);
  const only = fake(running());
  await runTask({ ...base, waitMinutes: 0, fetchImpl: only.fetchImpl });
  assert.equal(only.calls.length, 1);
});

test("the action refuses an empty key and an empty goal", async () => {
  const run = (env) => new Promise((done) => execFile(process.execPath, ["src/index.js"], { env: { PATH: process.env.PATH, GITHUB_OUTPUT: join(mkdtempSync(join(tmpdir(), "act-")), "out"), ...env } }, (error, stdout) => done({ code: error?.code ?? 0, stdout })));
  const noKey = await run({});
  assert.equal(noKey.code, 1);
  assert.match(noKey.stdout, /::error::The "api-key" input is empty/);
  const noGoal = await run({ "INPUT_API-KEY": "aut_FAKE" });
  assert.match(noGoal.stdout, /::add-mask::aut_FAKE/);
  assert.match(noGoal.stdout, /::error::The "goal" input is empty/);
});

test("every input the action declares is read, and every output is set", () => {
  const yml = readFileSync("action.yml", "utf8");
  const code = readFileSync("src/index.js", "utf8");
  const names = (block) => [...yml.split(`${block}:\n`)[1].split(/^\S/m)[0].matchAll(/^ {2}([\w-]+):$/gm)].map((m) => m[1]);
  assert.equal(names("inputs").length, 5);
  for (const name of names("inputs")) assert.ok(code.includes(`input("${name}")`), name);
  for (const name of names("outputs")) assert.ok(code.includes(`setOutput("${name}"`), name);
});
