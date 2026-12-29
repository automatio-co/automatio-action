const BASE_URL = "https://automatio.ai";
// The states in which a task no longer changes by itself.
const ENDED = new Set(["completed", "failed", "cancelled", "awaiting_input"]);
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);

const sleepFor = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One call to the API; a refusal becomes an error that says where to fix it. */
async function call(fetchImpl, apiKey, path, body) {
  const response = await fetchImpl(`${BASE_URL}${path}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: body && JSON.stringify(body),
    // The key goes to automatio.ai and to no address it could redirect to.
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  });
  const answer = await response.json().catch(() => ({}));
  if (response.ok) return answer;
  const said = typeof answer.error === "string" ? answer.error : `Automatio answered with status ${response.status}.`;
  const fix = answer.remedy?.action;
  const error = new Error(fix ? `${said.replace(/[.!]?$/, ".")} ${fix}` : said);
  error.status = response.status;
  throw error;
}

/** Start a task and wait for it. `idempotencyKey` makes a repeated start return the first task. */
export async function runTask({ apiKey, goal, continueTaskId, idempotencyKey, waitMinutes, onStart, fetchImpl = fetch, sleep = sleepFor, now = Date.now }) {
  const attempt = async (path, body) => {
    for (let tries = 0; ; tries++) {
      try {
        return await call(fetchImpl, apiKey, path, body);
      } catch (error) {
        // No status: the network failed. Repeating a start is safe, its key is the same.
        const passing = error.status === undefined || RETRY_STATUS.has(error.status);
        if (!passing || tries >= 4) throw error;
        await sleep(5000 * (tries + 1));
      }
    }
  };
  const deadline = now() + waitMinutes * 60_000;
  const started = await attempt("/api/v1/agent", {
    goal,
    idempotencyKey,
    ...(continueTaskId ? { conversationId: continueTaskId } : {}),
  });
  let task = { taskId: started.jobId, status: started.status, result: "", creditsSpent: 0 };
  onStart?.(task);
  while (waitMinutes > 0) {
    const job = await attempt(`/api/v1/agent/${encodeURIComponent(started.jobId)}`);
    task = { taskId: job.jobId, status: job.status, result: job.result || "", creditsSpent: job.creditsSpent || 0 };
    if (ENDED.has(task.status) || now() + 5000 > deadline) break;
    await sleep(5000);
  }
  return task;
}
