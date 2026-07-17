import { describe, expect, it } from "vitest";
import { ResponseError } from "../src/errors";
import { failureResponse, okResponse } from "../src/response";

async function expectResponse(response: Response, status: number, body: string): Promise<void> {
  expect(response.status).toBe(status);
  expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  await expect(response.text()).resolves.toBe(body);
}

describe("response mapping", () => {
  it("creates the standard success response", async () => {
    await expectResponse(okResponse(), 200, "ok");
  });

  it("uses a safe strict body and status for malformed ResponseErrors", async () => {
    await expectResponse(failureResponse(new ResponseError(499, ""), true), 499, "rollup_error");
    await expectResponse(
      failureResponse(new ResponseError(999, "invalid_status"), true),
      500,
      "invalid_status",
    );
  });

  it.each([
    [new ResponseError(400, "invalid_payload"), 400, "bad request"],
    [new ResponseError(404, "no_service"), 404, "not found"],
    [new ResponseError(405, "method_not_allowed"), 405, "method not allowed"],
    [new ResponseError(410, "channel_is_archived"), 410, "gone"],
    [new ResponseError(413, "payload_too_large"), 413, "payload too large"],
    [new ResponseError(418, "teapot"), 418, "error"],
  ])("maps a non-strict error to %s", async (error, status, body) => {
    const response = failureResponse(error, false);
    await expectResponse(response, status, body);
    if (error.code === "method_not_allowed") {
      expect(response.headers.get("allow")).toBe("POST");
    }
  });
});
