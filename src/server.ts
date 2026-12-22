import { chat } from "./agent.js";
import { config } from "dotenv";
config({ override: true });
import { z } from "zod";
import { extractEmail } from "./extract.js";
import express from "express";
console.log("key length:", process.env.ANTHROPIC_API_KEY?.length);
const app = express();
app.use(express.json());

app.get("/", (_req, res) => res.send("hello"));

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
app.listen(3000, () => console.log("http://localhost:3000"));