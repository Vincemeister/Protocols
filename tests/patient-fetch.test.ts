import assert from "node:assert/strict";
import test from "node:test";
import { patientFetch } from "../src/lib/supabase/patient-fetch.ts";

/** Answers with these statuses in turn; 0 is a dropped connection. */
function server(...statuses: number[]) {
  const asked: string[] = [];
  const ask = (async (_: unknown, init?: RequestInit) => {
    asked.push(init?.method ?? "GET");
    const status = statuses[asked.length - 1];
    if (!status) throw new Error("dropped");
    return new Response("", { status });
  }) as typeof fetch;
  return { asked, fetch: patientFetch(ask, [0, 0]) };
}

test("a read the database stopped is asked again", async () => {
  const s = server(500, 0, 200);
  assert.equal((await s.fetch("https://db.test/x")).status, 200);
  assert.equal(s.asked.length, 3);
});

test("the third failure is answered as it is", async () => {
  const s = server(500, 500, 500, 200);
  assert.equal((await s.fetch("https://db.test/x")).status, 500);
  assert.equal(s.asked.length, 3);
});

test("a refusal is an answer, and a write is never repeated", async () => {
  const refused = server(403, 200);
  assert.equal((await refused.fetch("https://db.test/x")).status, 403);
  const write = server(500, 200);
  assert.equal((await write.fetch("https://db.test/x", { method: "POST" })).status, 500);
  assert.equal(write.asked.length, 1);
});
