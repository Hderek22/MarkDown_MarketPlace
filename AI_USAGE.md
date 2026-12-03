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
- Writing `scripts/setup-accounts.ts` (`npm run setup:accounts`): creates the store and buyer testnet accounts from the operator account, funds them, enables automatic token association so buyers can receive lot tokens without an extra step, and writes IDs and keys straight into `.env.local` so keys never appear in the terminal. Caught that the SDK's `AccountBalanceQuery` is deprecated and switched the balance check to the mirror node REST API.
- Writing the Milestone 1 chain proof (`npm run chain-proof`) and shared helpers in `src/lib/hedera.ts`: HBAR transfer, lot token create, HCS topic create, post listing, read back via mirror node. Added an early test of the atomic settlement (HBAR buyer to store and lot token store to buyer in one transaction) since that is the riskiest piece of `settle_lot`. Found that the mirror node rejects `sequencenumber=gt:0` and fixed the topic reader.
- Writing the Milestone 1 agent proof (`npm run agent-proof`): a Claude Sonnet 5.5 store agent, through the Agent Kit's Vercel AI SDK adapter, calls `create_fungible_token_tool` to list a lot. This confirmed Claude works with the adapter (no OpenAI fallback needed). Read the tool's code to find that it signs as the client's account, so the agent runs as the store account and the store becomes token treasury. The script loads only that one tool and checks the token on the mirror node instead of trusting the agent's reply.
- Extending the setup script with the MarkDown Marketplace fee account, the order-book topic (any of store, buyer or marketplace may post; operator is admin so buyers can be added later) and the "MarkDown Lots" NFT collection.
- Milestone 2 scan to listing (`npm run store:list`): the order-book message formats and an in-memory reader that syncs from the mirror node (`src/lib/orderbook.ts`), and the store agent (`src/lib/store-agent.ts`): Claude, running as the store account, mints one NFT per lot with `mint_non_fungible_token_tool`; code then checks each serial's metadata on the mirror node before listing it. Debugging found the SDK's 2 HBAR default fee cap was below a batch mint's cost (the agent reported the failure instead of retrying), and that a dynamic SDK import broke account ID checks.
- Price drops on the simulated clock (`npm run store:clock`) and the manager page (`/manager`): CSV upload or demo scan, and a lots board that polls the order book. Read the bundled Next.js 16 docs before writing route handlers. Because Vercel has no always-on process to run the clock, reading the order book also posts any price drops that are due.
- Milestone 3 first buyer. Claude Code proposed and built: (1) settlement where the buyer builds and signs the atomic 3-way transfer and the store checks it against its own order book (one current unsold lot, at least the posted price, exact 97/3 split, nothing else) before co-signing, so the store key is never shared; (2) a split of responsibilities: rules enforce the buyer's limits and the LLM only decides buy-now-vs-wait and writes the reason, with `settle_lot` re-checking every limit so the LLM cannot buy outside them; (3) a custom Agent Kit plugin (`settle_lot`, `pass_lot`) built on the v4 `BaseTool`; (4) human approval above a per-buyer threshold, on the `/buyer` page. Tested on testnet: a fee-skipping transaction and a double sale are rejected; the agent bought lots with no manual step, waited when waiting saved money, and asked for approval only when a lot was about to expire.
- Milestone 4 second buyer: a Large Family account and agent whose limits (any milk and eggs up to $2.25/unit, never on the last day) make it buy at 50% off before the restaurant's 70% tier. Setup now updates the topic submit key when a posting account is added. Ran the full cycle 3 times on testnet (5 of 8 lots sold each time, 13.25 HBAR fees). Tested the same-lot race twice: in one process the store's lock lets one settlement through; across two separate store processes the chain settles only one and the loser pays only the network fee. Debugging found the funding script read a stale store balance from the mirror node.
- Milestone 5 pickup QR: the receipt QR holds a link to `/pickup?tx=<settlement tx>` so any phone camera opens the store's check (Claude Code's proposal). The check reads the transaction from the mirror node rather than our own records (succeeded, lot NFT from store to buyer, store and 3% fee paid, buyer still holds the NFT) and the store posts a `pickup` message so a receipt works once. Tested against real testnet settlements, including a second pickup, a bad ID and a non-lot transfer.
- Finding Hedera's official docs MCP server (`https://docs.hedera.com/mcp`, public and read-only) and adding it to `.mcp.json`, so Claude Code can search the Hedera docs directly.

**Derek decided**
- The product, the full loop, the stack and the milestone order (see `CLAUDE.md`).
- Renaming the plan file to `CLAUDE.md` so Claude Code loads it every session.
- Building Milestone 1 one step at a time, with a commit after each working step.
- Using Claude Sonnet 5.5 (`claude-sonnet-5-5`) as the model for the store and buyer agents.
- Adding the Hedera docs MCP server to the project.
- Entering Hedera's "Smartest DeFi" track instead of "Most Profitable Agent". Claude Code compared both against the plan: Most Profitable needs revenue from counterparties other than the builder, while Smartest DeFi's extras (on-chain events, guardrails, HCS audit trail, competing agents) were mostly already planned. Derek chose Smartest DeFi.
- Funding MarkDown Marketplace as a nonprofit model with a 3% platform fee on each sale, paid by the vendor out of sale proceeds, never added to the buyer's price. Derek dropped any tax-deduction claim for the fee.
- One NFT per lot in a single collection instead of a new token per lot. Claude Code measured real testnet fees (token create ~20 HBAR, NFT mint ~0.4 HBAR) and laid out the options; Derek chose whole-lot NFTs.
- Living within the testnet faucet (20 HBAR a day): Claude Code measured what actually leaves circulation (3% fees and network fees; lot payments recycle) and proposed halving lot sizes and buyer working balances, plus a 3-lot quick seed for testing. Derek approved it, keeping live HBAR pricing.
- Creating the operator account on the Hedera portal (ECDSA key) and creating the store and buyer accounts by script instead of by hand.
