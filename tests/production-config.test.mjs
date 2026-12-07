import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";

const check = extra => spawnSync(process.execPath, ["build/validate-production.mjs"], { encoding: "utf8", env: { ...process.env, ...extra } });
test("production requires Capitano's real API and domain", () => {
  assert.equal(check({}).status, 0);
  for (const extra of [{ VITE_CMS_SITE_CODE: "paxmoly" }, { VITE_SITE_ORIGIN: "http://localhost:5180" }, { VITE_LOCAL_FLASH_SALE: "1" }]) assert.notEqual(check(extra).status, 0);
});
test("frontend secret variables are rejected without revealing their values", () => {
  const value = "private-fixture-must-not-be-logged";
  const result = check({ VITE_OPENAI_API_KEY: value });
  assert.notEqual(result.status, 0);
  assert(!(result.stdout + result.stderr).includes(value));
});
