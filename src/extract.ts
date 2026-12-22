import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

export const EmailSchema = z.object({
  sender: z.string(),
  subject: z.string(),
  priority: z.enum(["low", "medium", "high"]),
  action_items: z.array(
    z.object({ task: z.string(), due: z.string().nullable() })
  ),
});

const SYSTEM = `Extract data from the email. Reply with ONLY a JSON object,
no explanation, no markdown fences, matching this JSON Schema:
${JSON.stringify(z.toJSONSchema(EmailSchema))}`;

export async function extractEmail(text: string) {
  const client = new Anthropic(); 
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: text }];
  let lastError = "";

  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = await client.messages.create({
      model: "claude-sonnet-5-5",
      max_tokens: 1024,
      system: SYSTEM,
      messages,
    });
    const raw = r.content.map(b => (b.type === "text" ? b.text : "")).join("");

    try {
      const clean = raw.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
      const parsed = EmailSchema.safeParse(JSON.parse(clean));
      if (parsed.success) return { data: parsed.data, attempts: attempt };
      lastError = z.prettifyError(parsed.error);
    } catch (e: any) {
      lastError = "Not valid JSON: " + e.message;
    }

    messages.push({ role: "assistant", content: raw });
    messages.push({ role: "user", content: `Rejected:\n${lastError}\nReturn corrected JSON only.` });
  }
  throw new Error("No valid JSON after 3 attempts: " + lastError);
}