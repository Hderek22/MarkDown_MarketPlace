# AI Usage

How AI tools were used to build MarkDown Marketplace during ETHGlobal's Agentic Markets hackathon.
All code in this repo was written during the event, starting from an empty repo.

**Tool:** Claude Code (Claude Opus 5.5), working in this repo from the terminal.
**Builder:** Derek Hall: product idea, build plan, every scope and design decision.

## Log

### Setup (Thu Dec 3)

**Claude Code helped with**
- Checking the Hedera Agent Kit package names against docs.hedera.com and the npm registry before installing anything. Confirmed: `@hashgraph/hedera-agent-kit` (v4), `@hashgraph/hedera-agent-kit-ai-sdk` (Vercel AI SDK adapter, needs `ai` v7), `@hiero-ledger/sdk`. The older `hedera-agent-kit` and `@hashgraph/sdk` names are legacy.
- Writing `.gitignore` so `.env*` files are ignored from the start.
- Catching that Agent Kit v4 and `ai` v7 need Node 22+ (the Mac had Node 20). Added Node 22 LTS through nvm for this project only and pinned it in `.nvmrc`.
- Scaffolding Next.js 16 (App Router, TypeScript, Tailwind) and installing the Hedera and AI SDK packages at exact versions.
- Reading the real tool names from the installed package (e.g. `transfer_hbar_tool`, `create_fungible_token_tool`, `create_topic_tool`, `submit_topic_message_tool`) instead of trusting example code, and confirming the v4 `BaseTool` / `Plugin` shape for the custom `settle_lot` tool.
- An offline smoke test: the toolkit loads 29 tools from the account, token and consensus plugins, and a Claude model wraps with the toolkit middleware.
- Finding Hedera's official docs MCP server (`https://docs.hedera.com/mcp`, public and read-only) and adding it to `.mcp.json`, so Claude Code can search the Hedera docs directly.

**Derek decided**
- The product, the full loop, the stack and the milestone order (see `CLAUDE.md`).
- Renaming the plan file to `CLAUDE.md` so Claude Code loads it every session.
- Building Milestone 1 one step at a time, with a commit after each working step.
- Using Claude Sonnet 5.5 (`claude-sonnet-5-5`) as the model for the store and buyer agents.
- Adding the Hedera docs MCP server to the project.
