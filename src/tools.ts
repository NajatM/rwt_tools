import { z } from "zod";

export interface Tool {
  name: string;
  description: string;
  schema: z.ZodType;
  run: (args: any) => Promise<unknown>;
}

const getTime: Tool = {
  name: "get_current_time",
  description: "Get the current date and time in an IANA timezone, e.g. Asia/Dubai or Asia/Tokyo.",
  schema: z.object({ timezone: z.string().default("Asia/Dubai") }),
  run: async ({ timezone }) => ({
    iso: new Date().toISOString(),
    local: new Date().toLocaleString("en-GB", { timeZone: timezone }),
  }),
};

export const registry = new Map<string, Tool>([getTime].map(t => [t.name, t]));

export const toolDefs = [...registry.values()].map(t => ({
  name: t.name,
  description: t.description,
  input_schema: z.toJSONSchema(t.schema) as any,
}));