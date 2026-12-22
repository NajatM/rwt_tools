import "dotenv/config";
import express from "express";
import { z } from "zod";
import { extractEmail } from "./extract.js";
import { chat, confirm } from "./agent.js";

const app = express();
app.use(express.json());
app.use(express.static("public")); // serves public/index.html at "/"

app.post("/api/extract", async (req, res) => {
  try {
    const { text } = z.object({ text: z.string().min(1) }).parse(req.body);
    res.json(await extractEmail(text));
  } catch (e: any) {
    res.status(422).json({ error: e.message });
  }
});

app.post("/api/chat", async (req, res) => {
  try {
    const { sessionId, message } = z
      .object({ sessionId: z.string().min(1), message: z.string().min(1) })
      .parse(req.body);
    res.json(await chat(sessionId, message));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/confirm", async (req, res) => {
  try {
    const { sessionId, approvals } = z
      .object({ sessionId: z.string().min(1), approvals: z.record(z.string(), z.boolean()) })
      .parse(req.body);
    res.json(await confirm(sessionId, approvals));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Built-in mock of the bookmarks API. Remove it once BOOKMARKS_API_URL points to rwt_web.
const bookmarks = [
  { id: 1, title: "Zod docs", url: "https://zod.dev" },
  { id: 2, title: "Open-Meteo", url: "https://open-meteo.com" },
  { id: 3, title: "Anthropic docs", url: "https://docs.anthropic.com" },
];
app.get("/mock/bookmarks", (_req, res) => res.json(bookmarks));
app.post("/mock/bookmarks", (req, res) => {
  const parsed = z.object({ title: z.string(), url: z.string().url() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "invalid bookmark" });
  const b = { id: bookmarks.length + 1, ...parsed.data };
  bookmarks.push(b);
  res.status(201).json(b);
});

app.listen(3000, () => console.log("http://localhost:3000"));