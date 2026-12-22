import { exec } from "./agent.js";

// 1) Invented tool: must be rejected, never executed
console.log((await exec({ id: "1", name: "delete_everything", input: {} })).log);

// 2) Wrong argument type: must be rejected by Zod
console.log((await exec({ id: "2", name: "get_current_time", input: { timezone: 123 } })).log);

// 3) Invalid timezone: must be rejected by the refine rule
console.log((await exec({ id: "3", name: "get_current_time", input: { timezone: "Mars/Base" } })).log);

// 4) Valid call: must run
console.log((await exec({ id: "4", name: "get_current_time", input: { timezone: "Asia/Tokyo" } })).log);