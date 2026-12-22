import { z } from "zod";

export interface Tool {
  name: string;
  description: string;
  schema: z.ZodType; // arguments are validated against this before run()
  run: (args: any) => Promise<unknown>;
}

// Returns true only if Intl recognizes the timezone name
const isValidTz = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const getTime: Tool = {
  name: "get_current_time",
  description: "Get the current date and time in an IANA timezone, e.g. Asia/Dubai or Asia/Tokyo.",
  schema: z.object({
    timezone: z.string().refine(isValidTz, "unknown IANA timezone").default("Asia/Dubai"),
  }),
  run: async ({ timezone }) => ({
    iso: new Date().toISOString(),
    local: new Date().toLocaleString("en-GB", { timeZone: timezone }),
  }),
};

// Registry: tool name -> tool. This is also the allowlist.
// To add a tool, define it above and add it to this array.
const allTools: Tool[] = [getTime];

export const registry = new Map<string, Tool>(allTools.map(t => [t.name, t]));

// The shape the API expects (name, description, JSON Schema)
export const toolDefs = allTools.map(t => ({
  name: t.name,
  description: t.description,
  input_schema: z.toJSONSchema(t.schema) as any,
}));