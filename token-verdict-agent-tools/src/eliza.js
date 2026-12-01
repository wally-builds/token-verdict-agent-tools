// ElizaOS plugin: CHECK_TOKEN action. Settings: TOKEN_VERDICT_WALLET_KEY (agent wallet, signs x402 locally), TOKEN_VERDICT_MAX_USD (default 0.05).
import { makePayingFetch, tokenVerdict } from "./index.js";
const ADDR = /(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})/;
export const checkTokenAction = {
  name: "CHECK_TOKEN",
  similes: ["TOKEN_SAFETY", "RUG_CHECK", "HONEYPOT_CHECK", "IS_TOKEN_SAFE"],
  description: "Grade a token (A-F) with honeypot sell simulation, taxes and liquidity before swapping. $0.01 USDC per check via x402.",
  validate: async (_rt, message) => ADDR.test(message?.content?.text || ""),
  handler: async (runtime, message, _state, _opts, callback) => {
    const token = (message.content.text.match(ADDR) || [])[1];
    const key = runtime.getSetting?.("TOKEN_VERDICT_WALLET_KEY");
    const max = Number(runtime.getSetting?.("TOKEN_VERDICT_MAX_USD") || 0.05);
    const fetchImpl = await makePayingFetch({ privateKey: key, maxUsd: max });
    const v = await tokenVerdict(token, { fetchImpl: fetchImpl || undefined });
    const text = v.paid ? `${v.symbol || token}: ${v.verdict} (score ${v.score}). Red flags: ${(v.red_flags || []).join(", ") || "none"}. Not financial advice.` : "Token check needs a funded agent wallet (TOKEN_VERDICT_WALLET_KEY, USDC on Base).";
    await callback?.({ text, content: v });
    return true;
  },
  examples: [[{ name: "{{user}}", content: { text: "is 0x532f27101965dd16442E59d40670FaF5eBB142E4 safe?" } }, { name: "{{agent}}", content: { text: "BRETT: A — Low risk", actions: ["CHECK_TOKEN"] } }]],
};
export const tokenVerdictPlugin = { name: "token-verdict", description: "Pre-swap token safety verdicts via x402", actions: [checkTokenAction] };
export default tokenVerdictPlugin;
