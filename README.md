# rwt_tools

A chat assistant that can act: structured JSON output and real tool calling.

## Setup
1. `npm install`
2. Create a `.env` file: `ANTHROPIC_API_KEY=your_key`
3. Optional: `BOOKMARKS_API_URL=...` (the rwt_web bookmarks API). Without it, a built-in mock is used.
4. `npm run dev`, then open http://localhost:3000

## Endpoints
- `POST /api/extract`: email text to JSON, validated with Zod, up to 3 repair attempts.
- `POST /api/chat`: tool-calling loop (max 6 steps), conversation kept per session on the server.
- `POST /api/confirm`: the user's decision for tools that change data.

## Tools
| Tool | Description | Confirmation |
|---|---|---|
| get_current_time | Current time in an IANA timezone | no |
| get_weather | Current weather by city (Open-Meteo) | no |
| list_bookmarks | List or search bookmarks | no |
| add_bookmark | Save a bookmark | yes |

## Safety
- Tools live in one registry (`src/tools.ts`), which is also the allowlist.
- Unknown tool names are never executed; arguments are validated with Zod before running.
- Every failure is returned to the model as an error result, so the server never crashes.
- Tools marked `mutating` wait for the user's confirmation. State is kept server-side.

## Add a tool
Define it in `src/tools.ts` and add it to the `allTools` array. Nothing else changes.

## Tests
`npx tsx src/test-security.ts` checks the allowlist and argument validation.