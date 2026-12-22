import Anthropic from "@anthropic-ai/sdk";
import { registry, toolDefs } from "./tools.js";

const MAX_STEPS = 6; 

export async function chat(userText: string) {
  const client = new Anthropic(); 
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: userText }];
  const calls: any[] = []; 

  for (let step = 0; step < MAX_STEPS; step++) {
    const r = await client.messages.create({
      model: "claude-sonnet-5-5",
      max_tokens: 1024,
      tools: toolDefs,
      messages,
    });

    messages.push({ role: "assistant", content: r.content }); // (1)

    const uses = r.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use"
    );
    if (uses.length === 0) { // (2)
      const text = r.content.map(b => (b.type === "text" ? b.text : "")).join("");
      return { text, calls };
    }

    const results: Anthropic.ToolResultBlockParam[] = []; // (3)
    for (const u of uses) {
      const tool = registry.get(u.name)!; 
      const output = await tool.run(u.input);
      calls.push({ name: u.name, input: u.input, output });
      results.push({
        type: "tool_result",
        tool_use_id: u.id,
        content: JSON.stringify(output),
      });
    }
    messages.push({ role: "user", content: results }); // (4)
  }
  return { text: "Too many tool steps.", calls };
}