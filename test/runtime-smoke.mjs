import assert from "node:assert/strict";
import { createHandler, parseBody } from "../dist/index.js";

assert.equal(parseBody("application/json", '{"text":"runtime smoke"}').text, "runtime smoke");

const response = await createHandler(() => undefined)(
  new Request("https://example.test/hook", {
    body: '{"text":"runtime smoke"}',
    method: "POST",
  }),
);
assert.equal(response.status, 200);
assert.equal(await response.text(), "ok");
