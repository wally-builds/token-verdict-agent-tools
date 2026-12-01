// token-verdict-agent-tools: one pre-trade check before every swap.
export const BASE_URL = "https://token-verdict.tariffdata.workers.dev";
export const PRICES = { verdict: 0.01, batch: 0.05, price: 0.001 };

/** Build a paying fetch from an EVM private key (USDC on Base). maxUsd caps each payment. */
export async function makePayingFetch({ privateKey, maxUsd = 0.05 } = {}) {
  if (!privateKey) return null;
  const { wrapFetchWithPayment, x402Client } = await import("@x402/fetch");
  const { registerExactEvmScheme } = await import("@x402/evm/exact/client");
  const { privateKeyToAccount } = await import("viem/accounts");
  const client = new x402Client();
  if (client.setSpendControls) client.setSpendControls({ maxAmountPerPayment: `$${maxUsd}` });
  registerExactEvmScheme(client, { signer: privateKeyToAccount(privateKey) });
  return wrapFetchWithPayment(fetch, client);
}

const EVM = /^0x[0-9a-fA-F]{40}$/, SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export function validToken(t) { return typeof t === "string" && (EVM.test(t) || SOL.test(t)); }

/** Token verdict. With no paying fetch, returns the 402 quote (nothing is paid). */
export async function tokenVerdict(token, { chain, fetchImpl, baseUrl = BASE_URL } = {}) {
  if (!validToken(token)) throw new Error("token must be an EVM address or Solana mint");
  const f = fetchImpl || fetch;
  const r = await f(`${baseUrl}/v1/verdict`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(chain ? { tokenAddress: token, chain } : { tokenAddress: token }) });
  if (r.status === 402) return { paid: false, status: 402, quote: r.headers.get("payment-required"), note: "Pass a paying fetch (makePayingFetch) to buy the verdict for $0.01 USDC on Base." };
  if (!r.ok) throw new Error(`token-verdict HTTP ${r.status}`);
  return { paid: true, ...(await r.json()) };
}

async function paidGet(path, params, { fetchImpl, baseUrl = BASE_URL } = {}) {
  const f = fetchImpl || fetch;
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const r = await f(`${baseUrl}${path}?${q}`);
  if (r.status === 402) return { paid: false, status: 402, quote: r.headers.get("payment-required") };
  if (!r.ok) throw new Error(`token-verdict HTTP ${r.status}`);
  return { paid: true, ...(await r.json()) };
}

/** Grade up to 10 tokens in one call ($0.05). Without a paying fetch, returns the 402 quote. */
export async function tokenVerdictBatch(tokens, { chain, ...opts } = {}) {
  const list = Array.isArray(tokens) ? tokens : String(tokens).split(",").map((t) => t.trim()).filter(Boolean);
  if (!list.length || list.length > 10 || !list.every(validToken)) throw new Error("tokens: 1-10 EVM addresses or Solana mints");
  return paidGet("/v1/verdict/batch", { tokens: list.join(","), chain }, opts);
}

/** Live DEX price, liquidity, volume, FDV, pair age ($0.001). */
export async function tokenPrice(token, { chain, ...opts } = {}) {
  if (!validToken(token)) throw new Error("token must be an EVM address or Solana mint");
  return paidGet("/v1/price", { token, chain }, opts);
}

/** Swap guard: returns {allow, verdict}. Fails closed (allow=false) on any error. */
export async function guardSwap(token, opts = {}) {
  try {
    const v = await tokenVerdict(token, opts);
    if (!v.paid) return { allow: false, reason: "verdict_not_purchased", verdict: v };
    const bad = v.security?.is_honeypot || ["D", "F"].includes(v.grade);
    return { allow: !bad, reason: bad ? v.verdict : "ok", verdict: v };
  } catch (e) { return { allow: false, reason: String(e.message || e) }; }
}

/** AgentKit-style / LangChain-style tool descriptor (framework-agnostic). */
export function tokenVerdictTool(opts = {}) {
  return {
    name: "token_verdict",
    description: "Check a token before buying: A-F grade, 0-100 score, honeypot sell simulation, buy/sell tax, liquidity, red flags. Base, Ethereum, BSC, Arbitrum, Polygon, Solana. Costs $0.01 USDC via x402.",
    schema: { type: "object", properties: { token: { type: "string" }, chain: { type: "string", enum: ["base", "ethereum", "bsc", "arbitrum", "polygon", "solana"] } }, required: ["token"] },
    invoke: async ({ token, chain }) => JSON.stringify(await tokenVerdict(token, { chain, ...opts })),
  };
}
