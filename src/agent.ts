import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { registry, toolDefs } from "./tools.js";

const MAX_STEPS = 6; // hard cap so the loop can never run forever

type ToolUse = Anthropic.ToolUseBlock;
type ToolResult = Anthropic.ToolResultBlockParam;

export interface CallLog {
  name: string;
  input: unknown;
  status: "ok" | "error" | "denied";
  output: unknown;
}

export interface PendingCall {
  id: string;
  name: string;
  input: unknown;
}

export interface ChatResult {
  text?: string; // final answer (absent while waiting for confirmation)
  calls: CallLog[];
  pending?: PendingCall[]; // actions waiting for the user's decision
}

// Server-side conversation state. The browser only holds a session id.
interface Session {
  messages: Anthropic.MessageParam[];
  held?: { uses: ToolUse[]; results: Map<string, ToolResult> };
}
const sessions = new Map<string, Session>();

const toResult = (id: string, content: unknown, isError = false): ToolResult => ({
  type: "tool_result",
  tool_use_id: id,
  content: typeof content === "string" ? content : JSON.stringify(content),
  is_error: isError,
});

// The only place where a tool can run: allowlist check, argument validation, then execution.
// Every failure is returned to the model as an error result instead of crashing the server.
export async function exec(u: { id: string; name: string; input: unknown }) {
  const fail = (msg: string) => ({
    block: toResult(u.id, msg, true),
    log: { name: u.name, input: u.input, status: "error" as const, output: msg },
  });

  // 1) Allowlist: unknown tool names are never executed
  const tool = registry.get(u.name);
  if (!tool) {
    return fail(`Unknown tool "${u.name}". Available tools: ${[...registry.keys()].join(", ")}`);
  }

  // 2) Validate arguments before running anything
  const parsed = tool.schema.safeParse(u.input);
  if (!parsed.success) {
    return fail(`Invalid arguments for ${u.name}:\n${z.prettifyError(parsed.error)}`);
  }

  // 3) Run, and turn any thrown error into an error result
  try {
    const output = await tool.run(parsed.data);
    return {
      block: toResult(u.id, output),
      log: { name: u.name, input: u.input, status: "ok" as const, output },
    };
  } catch (e: any) {
    return fail(`Tool ${u.name} failed: ${e.message}`);
  }
}

// Calls the model until it answers, or until a data-changing tool needs confirmation
async function run(s: Session): Promise<ChatResult> {
  const client = new Anthropic(); // created per request, after .env is loaded
  const calls: CallLog[] = [];

  for (let step = 0; step < MAX_STEPS; step++) {
    const r = await client.messages.create({
      model: "claude-sonnet-5-5",
      max_tokens: 1024,
      tools: toolDefs,
      messages: s.messages,
    });

    // The assistant turn (with its tool_use blocks) must be in the history
    s.messages.push({ role: "assistant", content: r.content });

    const uses = r.content.filter((b): b is ToolUse => b.type === "tool_use");
    if (uses.length === 0) {
      const text = r.content.map(b => (b.type === "text" ? b.text : "")).join("");
      return { text, calls };
    }

    // Several calls in one turn run in parallel.
    // Valid calls to data-changing tools are held back until the user decides.
    const results = new Map<string, ToolResult>();
    const held: ToolUse[] = [];
    await Promise.all(
      uses.map(async u => {
        const tool = registry.get(u.name);
        const argsOk = tool?.schema.safeParse(u.input).success;
        if (tool?.mutating && argsOk) {
          held.push(u);
          return;
        }
        const { block, log } = await exec(u);
        results.set(u.id, block);
        calls.push(log);
      })
    );

    if (held.length > 0) {
      s.held = { uses, results };
      return { calls, pending: held.map(u => ({ id: u.id, name: u.name, input: u.input })) };
    }

    // All results go back together, in the same order as the requests
    s.messages.push({ role: "user", content: uses.map(u => results.get(u.id)!) });
  }
  return { text: "Too many tool steps.", calls };
}

export async function chat(sessionId: string, userText: string): Promise<ChatResult> {
  const s = sessions.get(sessionId) ?? { messages: [] };
  sessions.set(sessionId, s);
  if (s.held) throw new Error("Confirm or deny the pending action first.");
  s.messages.push({ role: "user", content: userText });
  return run(s);
}

// approvals maps each pending tool_use id to the user's decision
export async function confirm(sessionId: string, approvals: Record<string, boolean>): Promise<ChatResult> {
  const s = sessions.get(sessionId);
  if (!s?.held) throw new Error("Nothing is waiting for confirmation.");

  const { uses, results } = s.held;
  s.held = undefined;
  const calls: CallLog[] = [];

  for (const u of uses) {
    if (results.has(u.id)) continue; // already executed in the first pass
    if (approvals[u.id] === true) {
      const { block, log } = await exec(u); // still validated and allowlisted
      results.set(u.id, block);
      calls.push(log);
    } else {
      results.set(u.id, toResult(u.id, "The user denied this action.", true));
      calls.push({ name: u.name, input: u.input, status: "denied", output: "The user denied this action." });
    }
  }

  s.messages.push({ role: "user", content: uses.map(u => results.get(u.id)!) });
  const next = await run(s);
  return { ...next, calls: [...calls, ...next.calls] };
}