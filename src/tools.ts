import { z } from "zod";

export interface Tool {
  name: string;
  description: string;
  schema: z.ZodType; // arguments are validated against this before run()
  mutating?: boolean; // true = changes data, so the user must confirm first
  run: (args: any) => Promise<unknown>;
}

// ---------- Tool 1: current time ----------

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

// ---------- Tool 2: weather (Open-Meteo, no API key) ----------

const getWeather: Tool = {
  name: "get_weather",
  description: "Get the current weather (temperature, humidity, wind) for a city by name.",
  schema: z.object({ city: z.string().min(1).max(80) }),
  run: async ({ city }) => {
    // Step 1: city name -> coordinates
    let geoRes: Response;
    try {
      geoRes = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(city)}`
      );
    } catch (e: any) {
      // Node hides the real reason in e.cause
      throw new Error(`Geocoding request failed: ${e.cause?.message ?? e.message}`);
    }
    if (!geoRes.ok) throw new Error(`Geocoding API returned ${geoRes.status}`);
    const geo: any = await geoRes.json();
    const place = geo.results?.[0];
    if (!place) throw new Error(`City not found: ${city}`);

    // Step 2: coordinates -> current weather
    const wRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
        `&current=temperature_2m,relative_humidity_2m,wind_speed_10m`
    );
    if (!wRes.ok) throw new Error(`Weather API returned ${wRes.status}`);
    const w: any = await wRes.json();

    return { city: place.name, country: place.country, current: w.current, units: w.current_units };
  },
};

// ---------- Tools 3 and 4: bookmarks ----------

// Real rwt_web API if configured, otherwise the built-in mock route from server.ts
const bookmarksUrl = () =>
  process.env.BOOKMARKS_API_URL ?? `http://localhost:${process.env.PORT ?? 3000}/mock/bookmarks`;

const listBookmarks: Tool = {
  name: "list_bookmarks",
  description: "List the user's saved bookmarks. Optionally filter by a search word.",
  schema: z.object({ query: z.string().max(100).optional() }),
  run: async ({ query }) => {
    const res = await fetch(bookmarksUrl());
    if (!res.ok) throw new Error(`Bookmarks API returned ${res.status}`);
    const items: any[] = await res.json();
    if (!query) return items;
    return items.filter(b => JSON.stringify(b).toLowerCase().includes(query.toLowerCase()));
  },
};

const addBookmark: Tool = {
  name: "add_bookmark",
  description: "Save a new bookmark. This changes data, so the user will be asked to confirm.",
  schema: z.object({ title: z.string().min(1).max(120), url: z.string().url() }),
  mutating: true,
  run: async (args) => {
    const res = await fetch(bookmarksUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    if (!res.ok) throw new Error(`Bookmarks API returned ${res.status}`);
    return res.json();
  },
};

// ---------- Registry (also the allowlist) ----------
// To add a tool: define it above and add it to this array. Nothing else changes.
const allTools: Tool[] = [getTime, getWeather, listBookmarks, addBookmark];

export const registry = new Map<string, Tool>(allTools.map(t => [t.name, t]));

// The shape the API expects (name, description, JSON Schema)
export const toolDefs = allTools.map(t => ({
  name: t.name,
  description: t.description,
  input_schema: z.toJSONSchema(t.schema) as any,
}));