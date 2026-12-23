# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-19 · Maker chose build_backend: worker.mjs serves the built pages (each of the 5 pages returns 200) and answers every route the approved backend contract declares, with each route's sample rep — why: The build check's sandbox_gate:backend floor failed: worker.mjs is still the starter Worker, which only serves the pages and answers no /api route, while lib/site-config.json declares runtimeCapabilityTruth.backendMode WORKER_REQUIRED. The (from run_3c1fe3d7-eae)

## Open issues
- 2026-12-20 · 替代品页 /skydive-ai-alternatives 仍 404；批次还在排队（add_page 改动待处理，等前面的工作完成），继续等待。 — why: 第十四轮自动跟进：批次未结束，按约定记录等待并安排约 40 分钟后复查。 (from dijiang:turn_7ddd5b5ba94b4b5e81d9)

## Lessons
- 2026-12-19 · On a free-first launch (no sign-in shown anywhere), the /api routes still have to exist and answer their not-ready forms: /api/auth/config → {"sign_in_ready":false}, POST /api/analyze → 503 api_key_missing, POST /api/pay — why: The contract's own acceptance tests are those three smoke answers, and the publish gate refuses a Worker that answers no /api route at all, so a free-first build still ships a full Worker; dropping the routes to match the absent UI would fail the gate and 404  (from run_3c1fe3d7-eae)
- 2026-12-19 · worker.mjs must be written from the approved backend contract (plan/backend-contract.md) — the starter Worker only serves pages and is never the finished backend; write it before anything else. — why: The first build run used every round and ended with the starter Worker in place while lib/site-config.json declared backendMode WORKER_REQUIRED: every /api call answered 404 and the publish gate refused the tree. (from run_3c1fe3d7-eae)
