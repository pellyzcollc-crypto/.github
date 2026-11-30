# hypower-oficina

Agent SDK project (`@grok/agent-sdk`). This file is
for coding agents editing the project. The served agent's prompt is
`bot/instructions.md`.

The root agent is the Hypower superintendent desk. Specialists live in
`bot/subagents/` and do not get their own tools. Buy quantities exist
only in `bot/tools/rollup-materiales.ts`. The notebook is
`bot/tools/cuaderno.ts`. A pasted Revu markups list is read by
`bot/tools/bluebeam.ts`. With `familias`, that read hands `paraRollup`
to the buy math in `rollup-materiales.ts`. Do not classify familia in
host code. Do not add a tool that sends mail or writes
to Procore, Smartsheet, Bluebeam, OpenSpace, or Navisworks.

## Loop

```bash
agent-sdk validate --dir .
agent-sdk info --dir . --json
agent-sdk run --dir . --message "..."
agent-sdk eval --dir .
npm run check
```

Run the CLI under Node, never Bun.

## Layout

- `bot/instructions.md` is the always-on prompt. Keep it short.
- `bot/tools/<name>.ts` is one tool per file. The filename is the tool name.
- `bot/lib/` is shared code. Never discovered.
- `evals/` is filesystem evals (`evals/evals.config.ts` required).
  Not `bot/evals/`. That path is ignored.

## Do not

- Grow host TypeScript for formatting, classification, or reply composition.
  That stays in instructions/skills. Host code owns auth, idempotency,
  evidence seeding, and side-effect gates.
- Add npm deps on a first cut. Stick to what `@grok/agent-sdk` already ships.
- Point `serve` at a parent folder during bring-up. It mounts every sibling.

## Pointers

- Operator contract: `README.md` (pasted-list buyout, `compra.listo`, notebook, setup).
- Package loop: `node_modules/@grok/agent-sdk/AGENTS.md`
- Skills: `node_modules/@grok/agent-sdk/skills/` (`create-agent`, `deploy`, `evals`, `hillclimb`, `debug`)
- Docs: `npx @grok/agent-sdk docs`
- LLM docs index: `node_modules/@grok/agent-sdk/dist/docs/llms.txt`
