import { randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";
import { runTask } from "./task.js";

const input = (name) => (process.env[`INPUT_${name.toUpperCase()}`] ?? "").trim();
// Workflow commands are lines: a value must not start a command of its own.
const oneLine = (text) => String(text).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
const fail = (message) => {
  console.log(`::error::${oneLine(message)}`);
  process.exitCode = 1;
};
const append = (file, text) => file && appendFileSync(file, text);
const setOutput = (name, value) => {
  const end = `end_${randomUUID()}`;
  append(process.env.GITHUB_OUTPUT, `${name}<<${end}\n${value}\n${end}\n`);
};

async function main() {
  const apiKey = input("api-key");
  if (!apiKey) return fail('The "api-key" input is empty. Pass it from a repository secret.');
  console.log(`::add-mask::${oneLine(apiKey)}`);
  const goal = input("goal");
  if (!goal) return fail('The "goal" input is empty.');
  const waitMinutes = Number(input("wait-minutes") || "15");
  if (!Number.isFinite(waitMinutes) || waitMinutes < 0) return fail('"wait-minutes" must be 0 or more.');

  const task = await runTask({
    apiKey,
    goal,
    continueTaskId: input("continue-task-id"),
    idempotencyKey: `github-${randomUUID()}`,
    waitMinutes,
    onStart: ({ taskId }) => console.log(`Started task ${taskId}`),
  });
  setOutput("task-id", task.taskId);
  setOutput("status", task.status);
  setOutput("result", task.result);
  setOutput("credits-spent", task.creditsSpent);
  if (waitMinutes === 0) return;

  console.log(`Task ${task.taskId}: ${task.status}, ${task.creditsSpent} credits`);
  if (input("summary") !== "false" && task.result) append(process.env.GITHUB_STEP_SUMMARY, `${task.result}\n`);
  if (task.status === "awaiting_input") return fail("The agent asked a question and waits for an answer. Put what it needs in the goal.");
  if (task.status !== "completed") return fail(task.status === "running" ? `The task still runs after ${waitMinutes} minutes. Raise "wait-minutes".` : `The task ended as ${task.status}. ${task.result}`);
}

main().catch((error) => fail(error.message));
