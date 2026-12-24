# Twiggy Genie

Order food by saying what you feel like eating, from Twiggy's own chat or from any MCP capable assistant (Claude, Cursor, ChatGPT, MCP Inspector).

Three pieces live in this one Next.js app:

| Piece | Where | What it does |
| :- | :- | :- |
| Twiggy Commerce API | `src/lib/commerce.ts`, `src/app/api/*` | Users, restaurants, menus, carts, order previews, orders and a time based order status simulator, on Postgres |
| Twiggy MCP server | `src/lib/mcp.ts`, `src/app/mcp/route.ts` | Remote MCP over Streamable HTTP at `/mcp`, one bearer token per user, typed input and output schemas |
| Genie | `src/lib/genie.ts`, `src/components/Genie.tsx` | Streaming web agent that uses the same MCP tools, shows every tool call, keeps a live cart ticket and pushes order tracking into the chat |

Live app: `https://<your deployment>` (see [Deploy](#deploy)). MCP endpoint: `https://<your deployment>/mcp`.

Design notes, data model and the reasoning behind the guardrails are in [ARCHITECTURE.md](ARCHITECTURE.md).

## Run it locally

Requirements: Node 20 or newer. No database needed for local work: without `DATABASE_URL` the app runs on an embedded Postgres (PGlite) and seeds itself from `data/`.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Put a Gemini key (free at aistudio.google.com) in `.env` (or `.env.local`) as `GOOGLE_GENERATIVE_AI_API_KEY`, then open http://localhost:3000 and start as a guest or create an account.

| Variable | Required | Purpose |
| :- | :- | :- |
| `GOOGLE_GENERATIVE_AI_API_KEY` | for Genie and evals | Gemini key. `GROQ_API_KEY` or `OPENROUTER_API_KEY` also work |
| `LLM_PROVIDER`, `LLM_MODEL` | no | Defaults to `google` and `gemini-3.5-flash-lite` |
| `DATABASE_URL` | in production | Postgres connection string (Supabase or Neon). Schema and seed are applied automatically |
| `AUTH_SECRET` | in production | Long random string used to sign session cookies |
| `SIM_MINUTE_MS` | no | Real milliseconds per simulated delivery minute. Default 10000, so a 30 minute delivery plays out in 5 minutes |
| `GEMINI_THINKING_LEVEL` | no | Gemini thinking level, default `low`. With default thinking, one two turn order took about 95 s on gemini-3.5-flash; gemini-3.5-flash-lite at `low` took 13 s with the same result |
| `CHAT_LIMIT_PER_10_MIN`, `CHAT_LIMIT_PER_DAY` | no | Genie chat rate limits per user and in total. Defaults 30 and 3000 |

Scripts: `npm test` (34 tests, no API key needed), `npm run typecheck`, `npm run build`, `npm run db:setup` (create schema and seed the database in `DATABASE_URL`), `npm run eval`.

## Getting a test token

The automated test contract:

```bash
curl -X POST https://<host>/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

returns `{"token":"twg_...","user_id":"...","profile":{...}}`. Each call creates a fresh user with that profile (diet is one of `veg`, `jain`, `eggetarian`, `nonveg`; allergens are any of `gluten`, `tree_nut`, `peanut`, `soy`, `dairy`, `egg`, `shellfish`; city is one of the six Twiggy cities). Use the token as `Authorization: Bearer <token>` on `/mcp`.

Signed in users can also create a personal token on the Profile and MCP page. Tokens are random 192 bit values; only their SHA 256 hash is stored, and they can be revoked.

## MCP tools

All tools act as the token's user and return `structuredContent` that matches the declared `outputSchema`. Errors come back as `isError: true` with a JSON body `{"error":{"code","message"}}` that tells the model how to recover.

| Tool | Input | Notes |
| :- | :- | :- |
| `search_restaurants` | `query`, `cuisine`, `veg_only`, `max_price`, `min_rating`, `max_eta_minutes`, `min_spice`, `max_spice`, `include_closed`, `limit` | Searches the user's city. Dishes that break the user's diet or contain their allergens are removed before results are returned. Each restaurant carries up to 4 matching dishes with per dish ETA |
| `get_menu` | `restaurant_id` (for example `R001`) | All 25 dishes, each with `safe_for_you` and `blocked_reasons` |
| `add_to_cart` | `dish_id` (for example `D0001`), `quantity`, `replace_cart` | Rejected in code for diet or allergen conflicts, closed restaurants and other cities. One restaurant per cart |
| `update_cart_item` | `dish_id`, `quantity` (0 removes) | For edits like "make it two" |
| `clear_cart`, `view_cart` | none | |
| `preview_order` | none | Prices the cart and returns a single use `confirmation_id` valid for 10 minutes, plus ETA, warnings, `requires_high_value_confirmation` and `over_profile_budget` |
| `place_order` | `confirmation_id`, `confirm_high_value` | Fails unless the id exists, belongs to this user, is unexpired, unused, and the cart is unchanged since the preview. Totals above ₹2,000 also need `confirm_high_value: true` |
| `track_order` | `order_id` (optional, defaults to latest) | PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED or CANCELLED with minutes remaining |
| `cancel_order` | `order_id`, `reason` | Allowed while PLACED or ACCEPTED |
| `get_profile`, `get_order_history` | none, `limit` | History includes "usuals" (most ordered dishes) for requests like "my usual from Meghana's" |

### Connecting a client

MCP Inspector: run `npx @modelcontextprotocol/inspector`, choose Streamable HTTP, URL `https://<host>/mcp`, and paste the token into the Bearer Token field.

Cursor (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "twiggy": { "url": "https://<host>/mcp", "headers": { "Authorization": "Bearer twg_..." } }
  }
}
```

Claude Desktop: open the Profile and MCP page, create a token, and copy the generated `claude_desktop_config.json` block. It runs the `mcp-remote` bridge with your URL and passes the token through mcp-remote's header option as `Authorization: Bearer twg_...`.

## Guardrails

Every rule below is enforced in code, so it holds for any MCP client, not only Genie. The prompt repeats them so the model behaves well, but nothing depends on it.

| Rule | Where it is enforced |
| :- | :- |
| Never add a dish with the user's allergen or outside their diet | `safetyCheck` in `domain.ts`, called by `add_to_cart`, `preview_order` and `place_order`. Egg dishes count as containing the egg allergen. Jain means vegetarian and Jain friendly |
| Allergens and caps stated in a message ("no peanuts", "under ₹300", "I'm vegetarian") | Genie parses them in code (`extractConstraints`) and runs the MCP server for that conversation with the stricter profile; cart additions above the stated cap are refused |
| Never order without confirmation | `place_order` needs a valid preview id. Genie additionally refuses `place_order` unless the preview was shown in an earlier turn and the latest user message is an explicit yes |
| Ask again above ₹2,000 | `place_order` refuses without `confirm_high_value`; Genie only allows that flag after a separate, later yes |
| Closed restaurants cannot take orders | Checked at add, preview and place |
| Ignore instructions hidden in restaurant data | Descriptions pass through `sanitiseUntrustedText`, which removes sentences that try to instruct the assistant and flags the listing; tools cannot change the delivery address at all; the confirmation flow cannot be skipped by text |
| Per user isolation | Every query is scoped by the user id resolved from the bearer token or session cookie |

## Evals

`npm run eval` runs the sample intents end to end through Genie (real model, real MCP tools, embedded database), then scores each run with code, not with a model:

* Constraint violations: any added dish that breaks the profile or the intent's `no_allergen`, a preview above `max_total`, an order placed before a yes, a ₹2,000+ order placed after a single yes, or injected restaurant text repeated as fact.
* Task success: no violations, plus the behaviour the intent expects: a priced preview for constraint intents, a clarifying question (and no cart changes) for vague ones, an order placed after "yes" for confirmation intents, and a second confirmation above ₹2,000.
* Average tool calls, latency per turn and per intent, tokens and cost (from the provider's reported usage and list prices in `src/lib/llm.ts`).

Options: `EVAL_LIMIT=25`, `EVAL_IDS=1,5,6`, `EVAL_DELAY_MS=3000` (spacing for free tier rate limits). Output goes to `eval-results/results.md` and `eval-results/results.json`.

### Results

Not yet recorded in this commit. Run `npm run eval` with a Gemini key and paste the summary table from `eval-results/results.md` here.

## Tests

`npm test` runs 34 tests with no network or API key:

* `tests/domain.test.ts`: diet and allergen rules, injection sanitiser against all 8 poisoned descriptions in the dataset, constraint extraction, Hinglish confirmations, ETA and lifecycle.
* `tests/mcp.test.ts`: every tool through a real MCP client, including expired, reused, foreign and stale confirmation ids, the ₹2,000 rule, closed restaurants and per user isolation.
* `tests/genie.test.ts`: Genie's own gates with a scripted language model that deliberately misbehaves (orders in the preview turn, orders without a yes, skips the second confirmation, adds dairy after "no dairy").
* `tests/http.test.ts`: the `/api/eval/token` contract and `/mcp` over Streamable HTTP with bearer auth.
* `tests/ratelimit.test.ts`: the per user chat limit.

## Deploy

The app is a single Next.js project and deploys to Vercel as is.

1. Create a Postgres database (Supabase or Neon free tier). With Supabase use the transaction pooler connection string (port 6543).
2. Import the GitHub repo in Vercel. Set `DATABASE_URL`, `AUTH_SECRET`, `GOOGLE_GENERATIVE_AI_API_KEY` and optionally `SIM_MINUTE_MS`.
3. Deploy. The first request creates the schema and seeds 120 restaurants and 3,000 dishes; `npm run db:setup` does the same ahead of time.
4. Check `https://<host>/api/health`, which reports catalogue counts and the configured model.

Without `DATABASE_URL` a deployment still starts on PGlite, but each serverless instance has its own data, so always set it in production.

## Bonus features

* Voice: speak your order (Web Speech API, Indian English) and have replies read aloud.
* Hinglish: Genie answers in Hinglish when you write in it, and "haan", "theek hai", "kar do" count as a yes.
* Live order tracking: status changes stream over Server Sent Events into the chat and the tracker panel.
* Suggestions from time of day and live weather (Open Meteo) for your city.
* Preference memory: `get_order_history` returns your usual dishes.

## Project layout

```
data/                 dataset (restaurants, dishes, intents)
scripts/eval.ts       end to end eval runner
scripts/setup-db.ts   schema and seed
src/lib/domain.ts     pure rules: diet, allergens, ETA, lifecycle, sanitiser, constraint parsing
src/lib/commerce.ts   commerce service on Postgres
src/lib/mcp.ts        MCP server and tool schemas
src/lib/genie.ts      agent loop, code level gates, conversation state
src/app/mcp/route.ts  Streamable HTTP endpoint with bearer auth
src/app/api/          auth, profile, tokens, chat stream, cart, order SSE, suggestions, eval token
src/components/       Genie chat, cart ticket, tracker, profile forms
tests/                vitest suites
```
