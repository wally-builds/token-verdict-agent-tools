// Local stdio MCP server for Token Verdict.
// - initialize / tools/list answer locally (no network, no wallet needed).
// - tools/call: if TOKEN_VERDICT_WALLET_KEY is set (agent's own EVM key, USDC on Base),
//   the call is paid via x402 and the real result is returned; otherwise the remote
//   MCP server's free answer (price quote + ready-to-pay URL) is returned.
// Zero runtime dependencies; @x402/fetch, @x402/evm and viem are only needed for paid calls.
import { createInterface } from "node:readline";
import { BASE_URL, makePayingFetch } from "./index.js";

export const SERVER_INFO = { name: "token-verdict-agent-tools", title: "Token Verdict (x402)", version: "0.2.0" };
const CHAINS = "base, ethereum, bsc, arbitrum, polygon, solana";
export const TOOLS = [
  { name: "pricing", description: "List paid endpoints with USDC price and example URL. Free.", inputSchema: { type: "object", properties: {} } },
  { name: "token_verdict", description: "Token verdict before a swap: A-F grade, 0-100 score, one-line verdict, honeypot sell simulation, buy/sell tax and red flags for any Base/Ethereum/BSC/Arbitrum/Polygon/Solana token. $0.01 USDC on Base via x402.", inputSchema: { type: "object", properties: { token: { type: "string", description: "Token contract address (0x...) or Solana mint" }, chain: { type: "string", description: `Optional: ${CHAINS}. Auto-detected if omitted` } }, required: ["token"] } },
  { name: "token_verdict_batch", description: "Grade up to 10 tokens in one call, ranked best to worst. $0.05 USDC on Base via x402.", inputSchema: { type: "object", properties: { tokens: { type: "string", description: "Comma-separated token addresses, max 10" }, chain: { type: "string", description: "Optional chain for all tokens" } }, required: ["tokens"] } },
  { name: "token_price", description: "Live DEX price, liquidity, 24h volume, FDV and pair age for any token. $0.001 USDC on Base via x402.", inputSchema: { type: "object", properties: { token: { type: "string", description: "Token contract address (0x...) or Solana mint" }, chain: { type: "string", description: `Optional: ${CHAINS}. Auto-detected if omitted` } }, required: ["token"] } },
];
const PATHS = { token_verdict: ["/v1/verdict", "token"], token_verdict_batch: ["/v1/verdict/batch", "tokens"], token_price: ["/v1/price", "token"] };

let payingFetch; // lazily built, null when no wallet key
async function getPayingFetch(env) {
  if (payingFetch !== undefined) return payingFetch;
  const key = env.TOKEN_VERDICT_WALLET_KEY;
  payingFetch = key ? await makePayingFetch({ privateKey: key, maxUsd: Number(env.TOKEN_VERDICT_MAX_USD || 0.05) }) : null;
  return payingFetch;
}

async function remoteMcp(method, params, baseUrl) {
  const r = await fetch(`${baseUrl}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message || "remote error");
  return j.result;
}

export async function callTool(name, args = {}, { env = process.env, baseUrl = BASE_URL } = {}) {
  const text = (o) => ({ content: [{ type: "text", text: typeof o === "string" ? o : JSON.stringify(o) }] });
  if (name !== "pricing" && !PATHS[name]) return { ...text(`unknown tool: ${name}`), isError: true };
  const pf = name === "pricing" ? null : await getPayingFetch(env);
  if (!pf) return await remoteMcp("tools/call", { name, arguments: args }, baseUrl);
  const [path, field] = PATHS[name];
  const q = new URLSearchParams({ [field]: String(args[field] || "") });
  if (args.chain) q.set("chain", String(args.chain));
  const r = await pf(`${baseUrl}${path}?${q}`);
  if (!r.ok) return { ...text(`HTTP ${r.status}: ${await r.text()}`), isError: true };
  return text(await r.json());
}

export async function handle(msg, opts = {}) {
  const { id, method, params } = msg || {};
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  if (id === undefined || id === null) return null; // notification
  try {
    if (method === "initialize") return ok({ protocolVersion: params?.protocolVersion || "2025-06-18", capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: "Pre-swap token safety verdicts. Paid tools use x402 (USDC on Base). Set TOKEN_VERDICT_WALLET_KEY to let this server pay; without it you get the price quote and a ready-to-pay URL. Not financial advice." });
    if (method === "ping") return ok({});
    if (method === "tools/list") return ok({ tools: TOOLS });
    if (method === "tools/call") return ok(await callTool(params?.name, params?.arguments, opts));
    if (method === "resources/list") return ok({ resources: [] });
    if (method === "prompts/list") return ok({ prompts: [] });
    return { jsonrpc: "2.0", id, error: { code: -32601, message: "method not found" } };
  } catch (e) {
    return { jsonrpc: "2.0", id, error: { code: -32603, message: String(e?.message || e) } };
  }
}

export function start() {
  const rl = createInterface({ input: process.stdin });
  rl.on("line", async (line) => {
    if (!line.trim()) return;
    let msg; try { msg = JSON.parse(line); } catch { process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }) + "\n"); return; }
    const out = await handle(msg);
    if (out) process.stdout.write(JSON.stringify(out) + "\n");
  });
}
