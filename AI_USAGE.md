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

**Derek decided**
- The product, the full loop, the stack and the milestone order (see `CLAUDE.md`).
- Renaming the plan file to `CLAUDE.md` so Claude Code loads it every session.
- Building Milestone 1 one step at a time, with a commit after each working step.
