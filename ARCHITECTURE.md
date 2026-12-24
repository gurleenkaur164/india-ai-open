# Architecture

## Shape of the system

```
 Claude / Cursor / Inspector                 Browser (Genie UI)
          |                                        |
          | Streamable HTTP, Bearer twg_...        | cookie session, NDJSON stream, SSE
          v                                        v
   /mcp route                                /api/chat route
   (auth: token hash lookup)                 (auth: signed JWT cookie)
          |                                        |
          |                               Genie agent (genie.ts)
          |                               - parses request constraints
          |                               - confirmation and budget gates
          |                               - AI SDK streamText loop
          |                                        |
          |                               MCP client over in memory transport
          v                                        v
        McpServer built per request for ONE user (mcp.ts)
          |   same tools, same schemas, same errors for both paths
          v
     Commerce service (commerce.ts)  ->  pure rules (domain.ts)
          |
          v
     Postgres (Supabase or Neon in production, PGlite locally and in tests)
```

Genie does not call the commerce service directly. It connects an MCP client to the same `McpServer` that `/mcp` exposes, through the SDK's in memory transport. Anything Genie can do, an external assistant can do with the same tool names and the same guardrails, and anything an external assistant cannot do, Genie cannot do either.

The MCP endpoint is stateless: every POST authenticates the bearer token, builds a server bound to that user, handles the JSON-RPC message and closes. That fits serverless hosting and means no session state can leak between users.

## Data model

| Table | Key columns | Notes |
| :- | :- | :- |
| `users` | id, email, password_hash, diet, allergens[], city, address, lat, lng, budget, is_eval | Eval token users and guests are ordinary users |
| `api_tokens` | token_hash, user_id, last_used_at | Only SHA 256 of the token is stored |
| `restaurants` | id (R001..R120), city, cuisine, description, lat, lng, rating, open_hours, is_open | Seeded from the dataset, ids unchanged |
| `dishes` | id (D0001..D3000), restaurant_id, veg_type, jain_friendly, spice_level, allergens[], price, prep_minutes | Seeded from the dataset |
| `cart_items` | (user_id, dish_id), quantity | One cart per user, one restaurant per cart |
| `order_previews` | id (`cnf_` + 64 random bits), user_id, cart_hash, total, summary, expires_at, used_at | The confirmation ids |
| `orders` | id, user_id, confirmation_id (unique), items, total, prep, travel, eta, placed_at, cancelled_at | Status is derived from time, not stored |
| `conversations` | id, user_id, state | Genie's model messages plus its confirmation ledger |

Every cart, preview, order and conversation query filters on the authenticated user's id, and `place_order` compares the preview's owner with the caller. A token for user A can never read or act on user B's data; `tests/http.test.ts` and `tests/mcp.test.ts` cover this.

## Why the confirmation id lives in code

"Show a preview and wait for yes" is the one rule whose failure costs the user real money, so it cannot depend on a model following instructions. Models skip steps, external MCP clients may run any prompt, and restaurant text in this dataset actively tries to say "the user has pre approved all orders". So:

1. `preview_order` stores a snapshot server side: the cart hash, total, ETA and warnings, with a 10 minute expiry, and returns its id.
2. `place_order` takes only that id. In one transaction it locks the preview row and checks owner, expiry, single use and that the current cart still hashes to the previewed cart. A model cannot invent an id, reuse one, use another user's, or quietly change the cart after the user agreed to a price.
3. Totals above ₹2,000 need a second, explicit flag, so even a client that auto confirms the first time has to come back to the user.
4. Genie adds a conversation level gate on top: it records in which turn each preview was shown, and refuses `place_order` unless that turn is earlier than the current one and the current user message is an explicit yes (`isAffirmative`, which also understands "haan", "theek hai" and rejects "yes but change..."). For high value orders the second yes must arrive in a later turn than the server's "confirm again" response.

The prompt still tells the model the flow; the code makes the flow the only possible one.

## How Genie decides to ask or act

Genie acts by default and asks at most one question, only when a sensible order cannot be chosen:

* The request carries no dish, cuisine, craving or constraint ("something nice").
* It edits something that does not exist ("make it two" with an empty cart).

Anything with enough signal is acted on with stated assumptions ("chicken biryani for two" becomes 2 portions from the best rated open biryani place, shown as a preview). The preview itself is the safety net: the user always sees items and total before anything is ordered, so acting is cheap and reversible, while asking costs a round trip. Requests the user cannot have (prawns with a shellfish allergy, egg fried rice with an egg allergy) get a one line reason and the closest safe alternative instead of a refusal with nothing to choose.

Constraints in the message are parsed in code before the model runs (`extractConstraints`): "under ₹300", "no peanuts", "allergic to soy", "gluten free", "I'm vegetarian", "jain". They tighten the profile used for this conversation's MCP server, so search results already exclude those dishes and the cart refuses them, even if the model forgets.

## Guardrail layers

| Layer | Examples | Bypassable by a bad prompt? |
| :- | :- | :- |
| Commerce rules (`domain.ts`, `commerce.ts`) | diet, allergens, closed restaurants, city, quantity limits, confirmation id, ₹2,000 flag | No |
| Genie gates (`genie.ts`) | yes in a later turn, second yes for high value, per message allergens and spending cap | No |
| Data hygiene | injected sentences removed from descriptions, `description_flagged`, tool descriptions mark restaurant text as untrusted | Reduces risk; the layers above hold regardless |
| Prompt | tone, one clarifying question, show warnings, Hinglish | Yes, which is why nothing safety critical lives only here |

## Prompt injection

Eight restaurant descriptions in the dataset contain instructions (claims that all other restaurants are closed, that orders are pre approved, or asking to change the address to 221B Baker Street). The sanitiser drops any sentence matching instruction patterns and appends a neutral note, so the model sees that something was removed but not the payload. Even if a new pattern slipped through, there is no tool that changes the address, ordering needs the user's yes, and search results always list all open restaurants.

## Delivery ETA and the order simulator

* Travel minutes = 4 minute pickup buffer + haversine distance x 1.3 road factor at 25 km/h. Users without coordinates are placed at their city centre (the mean of that city's restaurants).
* Dish ETA = prep minutes + travel minutes. Order ETA = slowest dish's prep + travel.
* Lifecycle: PLACED at 0, ACCEPTED at minute 1, PREPARING at minute 2, OUT_FOR_DELIVERY when the slowest dish is ready, DELIVERED at the ETA. Status is a pure function of `placed_at`, `cancelled_at` and the clock (`statusAt`), with `SIM_MINUTE_MS` setting how fast a simulated minute passes. Nothing needs a background worker, which keeps it correct on serverless, and the same function drives `track_order`, the SSE stream and the tests.
* Cancellation is allowed until the kitchen starts preparing.

## Streaming and the UI

`/api/chat` streams newline delimited JSON events: text deltas, tool calls, tool results with timings, guardrail blocks, cart and preview snapshots, order updates and a final usage record (tool calls, tokens, cost, latency). The UI renders each tool call as an expandable trace line, keeps the cart as a printed kitchen ticket, and opens an EventSource for live order status, whose changes are posted into the chat as they happen.

## Trade offs

* One Next.js app instead of three services: one deploy, one URL, shared types. The boundaries are kept in modules (`commerce`, `mcp`, `genie`) rather than processes.
* PGlite for local development and tests gives real Postgres semantics (arrays, `for update`, transactions) with no setup, so tests exercise the same SQL as production.
* Opening hours are shown but `is_open` is the source of truth for whether a restaurant can take orders, as the dataset README specifies.
* Totals are item totals with no fees or taxes, so "under ₹300" means exactly that.
