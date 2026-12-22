import "dotenv/config";
import express from "express";
import { z } from "zod";
import { extractEmail } from "./extract.js";
import { chat } from "./agent.js";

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
    const { message } = z.object({ message: z.string().min(1) }).parse(req.body);
    res.json(await chat(message));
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

app.listen(3000, () => console.log("http://localhost:3000"));