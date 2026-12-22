import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { registry, toolDefs } from "./tools.js";

const MAX_STEPS = 6; // hard cap so the loop can never run forever

interface ToolUse {
  id: string;
  name: string;
  input: unknown;
}

export interface CallLog {
  name: string;
  input: unknown;
  status: "ok" | "error";
  output: unknown;
}

const toResult = (id: string, content: unknown, isError = false): Anthropic.ToolResultBlockParam => ({
  type: "tool_result",
  tool_use_id: id,
  content: typeof content === "string" ? content : JSON.stringify(content),
  is_error: isError,
});

// The only place where a tool can run: allowlist check, argument validation, then execution.
// Every failure is returned to the model as an error result instead of crashing the server.
export async function exec(u: ToolUse): Promise<{ block: Anthropic.ToolResultBlockParam; log: CallLog }> {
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
      log: { name: u.name, input: u.input, status: "ok", output },
    };
  } catch (e: any) {
    return fail(`Tool ${u.name} failed: ${e.message}`);
  }
}

export async function chat(userText: string) {
  const client = new Anthropic(); // created per request, after .env is loaded
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: userText }];
  const calls: CallLog[] = [];

  for (let step = 0; step < MAX_STEPS; step++) {
    const r = await client.messages.create({
      model: "claude-sonnet-5-5",
      max_tokens: 1024,
      tools: toolDefs,
      messages,
    });

    // The assistant turn (with its tool_use blocks) must be in the history
    messages.push({ role: "assistant", content: r.content });

    const uses = r.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use"
    );
    if (uses.length === 0) {
      const text = r.content.map(b => (b.type === "text" ? b.text : "")).join("");
      return { text, calls };
    }

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const u of uses) {
      const { block, log } = await exec(u);
      results.push(block);
      calls.push(log);
    }
    messages.push({ role: "user", content: results });
  }
  return { text: "Too many tool steps.", calls };
}