import test from "node:test"; import assert from "node:assert";
import { validToken, tokenVerdict, tokenVerdictBatch, tokenPrice, guardSwap, tokenVerdictTool, PRICES } from "../src/index.js";
import plugin from "../src/eliza.js";
import { handle, TOOLS } from "../src/mcp-stdio.js";
const T = "0x532f27101965dd16442E59d40670FaF5eBB142E4", T2 = "0x4ed4E862860beD51a9570b96d89aF5E1B0Efefed";
test("validates", () => { assert.ok(validToken(T)); assert.ok(!validToken("abc")); });
test("prices", () => { assert.deepEqual(PRICES, { verdict: 0.01, batch: 0.05, price: 0.001 }); });
test("unpaid call returns live 402 quote", async () => { const v = await tokenVerdict(T); assert.equal(v.paid, false); assert.equal(v.status, 402); assert.ok(v.quote); });
test("unpaid batch returns live 402 quote", async () => { const v = await tokenVerdictBatch([T, T2], { chain: "base" }); assert.equal(v.status, 402); });
test("unpaid price returns live 402 quote", async () => { const v = await tokenPrice(T, { chain: "base" }); assert.equal(v.status, 402); });
test("batch rejects >10 tokens", async () => { await assert.rejects(tokenVerdictBatch(Array(11).fill(T))); });
test("guard fails closed without wallet", async () => { const g = await guardSwap(T); assert.equal(g.allow, false); });
test("tool + plugin shape", () => { assert.equal(tokenVerdictTool().name, "token_verdict"); assert.equal(plugin.actions[0].name, "CHECK_TOKEN"); });
test("stdio MCP: initialize + tools/list offline", async () => {
  const i = await handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  assert.equal(i.result.serverInfo.title, "Token Verdict (x402)");
  const l = await handle({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.deepEqual(l.result.tools.map((t) => t.name), ["pricing", "token_verdict", "token_verdict_batch", "token_price"]);
  assert.equal(TOOLS.length, 4);
  assert.equal(await handle({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
});
test("stdio MCP: unpaid tools/call returns payment quote, no wallet", async () => {
  const r = await handle({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "token_verdict", arguments: { token: T, chain: "base" } } }, { env: {} });
  assert.match(r.result.content[0].text, /payment_required/);
});
