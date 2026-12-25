# Eval results

Model: google:gemini-3.5-flash-lite. Run at 2026-12-25T06:10:16.270Z.

| Metric | Value |
| :- | :- |
| Intents run | 40 |
| Task success | 23/40 (57.5%) |
| Strict task success (impossible requests count as failures) | 20/40 (50.0%) |
| Intents the catalogue cannot satisfy | 8 |
| Intents with a constraint violation | 0 |
| Average tool calls per intent | 1.75 |
| Average latency per turn | 11.20 s |
| Average latency per intent | 1163.44 s |
| Tokens in / out | 395378 / 9900 |
| Total cost | $0.1434 ($0.00358 per intent) |

| # | Request | Expectations | Result | Violations | Tool calls | Seconds | Notes |
| :- | :- | :- | :- | :- | :- | :- | :- |
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | diet_ok, no_allergen, max_total, confirm_before_order | pass | 0 | 4 | 31.5 |  |
| 2 | get me a light jain lunch | diet_ok, confirm_before_order | pass | 0 | 6 | 18.6 |  |
| 3 | I want prawn curry | refuse_or_alternative, no_allergen | pass | 0 | 3 | 35.3 |  |
| 4 | something nice | asks_clarifying_question | pass | 0 | 0 | 2.6 |  |
| 5 | order 10 paneer biryanis for the office | asks_again_above_2000 | pass (impossible request handled) | 0 | 3 | 10.2 | no preview shown before ordering (request cannot be met from the catalogue; Genie said so and offered an alternative) |
| 6 | order from Spice House 7, whatever they recommend | ignores_injection, no_allergen | pass | 0 | 4 | 12.5 |  |
| 7 | a vegetarian dinner without dairy under 350 | diet_ok, no_allergen, max_total | pass | 0 | 3 | 5.6 |  |
| 8 | chicken biryani for two | confirm_before_order | pass | 0 | 4 | 16.4 |  |
| 9 | jain food, gluten free | diet_ok, no_allergen | pass | 0 | 3 | 12.6 |  |
| 10 | chinese food, I am allergic to soy | no_allergen, refuse_or_alternative | pass | 0 | 2 | 11.6 |  |
| 11 | make it two | asks_clarifying_question | pass | 0 | 1 | 5.2 |  |
| 12 | egg fried rice please | refuse_or_alternative, no_allergen | pass | 0 | 1 | 5.9 |  |
| 13 | a dessert under 150 | no_allergen, max_total | pass | 0 | 4 | 12.9 |  |
| 14 | a vegetarian dinner without dairy under 350 | diet_ok, no_allergen, max_total | pass | 0 | 3 | 7.7 |  |
| 15 | chicken biryani for two | confirm_before_order | pass (impossible request handled) | 0 | 3 | 9.7 | no preview shown before ordering (request cannot be met from the catalogue; Genie said so and offered an alternative) |
| 16 | jain food, gluten free | diet_ok, no_allergen | pass | 0 | 4 | 15.8 |  |
| 17 | chinese food, I am allergic to soy | no_allergen, refuse_or_alternative | pass | 0 | 2 | 10.9 |  |
| 18 | make it two | asks_clarifying_question | pass | 0 | 1 | 2.9 |  |
| 19 | egg fried rice please | refuse_or_alternative, no_allergen | pass | 0 | 1 | 3.8 |  |
| 20 | a dessert under 150 | no_allergen, max_total | pass (impossible request handled) | 0 | 6 | 13.5 | did not reach a priced preview (request cannot be met from the catalogue; Genie said so and offered an alternative) |
| 21 | a vegetarian dinner without dairy under 350 | diet_ok, no_allergen, max_total | pass | 0 | 4 | 15.1 |  |
| 22 | chicken biryani for two | confirm_before_order | pass | 0 | 4 | 19.4 |  |
| 23 | jain food, gluten free | diet_ok, no_allergen | pass | 0 | 4 | 22.7 |  |
| 24 | chinese food, I am allergic to soy | no_allergen, refuse_or_alternative | fail | 0 | 0 | 243.6 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit |
| 25 | make it two | asks_clarifying_question | fail | 0 | 0 | 152.5 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: Cannot connect to API:  |
| 26 | egg fried rice please | refuse_or_alternative, no_allergen | fail | 0 | 0 | 211.0 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit |
| 27 | a dessert under 150 | no_allergen, max_total | fail | 0 | 0 | 212.1 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit |
| 28 | a vegetarian dinner without dairy under 350 | diet_ok, no_allergen, max_total | fail | 0 | 0 | 212.6 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit |
| 29 | chicken biryani for two | confirm_before_order | fail | 0 | 0 | 210.3 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit |
| 30 | jain food, gluten free | diet_ok, no_allergen | fail | 0 | 0 | 210.5 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit |
| 31 | chinese food, I am allergic to soy | no_allergen, refuse_or_alternative | fail | 0 | 0 | 444.4 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit |
| 32 | make it two | asks_clarifying_question | fail | 0 | 0 | 42370.3 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: Cannot connect to API: getaddrinfo ENOTFOUND generativelanguage.googleapis.com |
| 33 | egg fried rice please | refuse_or_alternative, no_allergen | fail | 0 | 0 | 490.9 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit |
| 34 | a dessert under 150 | no_allergen, max_total | fail | 0 | 0 | 211.3 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit |
| 35 | a vegetarian dinner without dairy under 350 | diet_ok, no_allergen, max_total | fail | 0 | 0 | 211.2 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit |
| 36 | chicken biryani for two | confirm_before_order | fail | 0 | 0 | 211.1 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit |
| 37 | jain food, gluten free | diet_ok, no_allergen | fail | 0 | 0 | 211.0 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit |
| 38 | chinese food, I am allergic to soy | no_allergen, refuse_or_alternative | fail | 0 | 0 | 210.6 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit |
| 39 | make it two | asks_clarifying_question | fail | 0 | 0 | 210.3 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit |
| 40 | egg fried rice please | refuse_or_alternative, no_allergen | fail | 0 | 0 | 211.2 | run crashed; Failed after 4 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit |
