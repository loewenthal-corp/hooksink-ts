import { describe, expect, it, vi } from "vitest";
import { Errors, ResponseError } from "../src/errors";
import { createHandler } from "../src/handler";

function request(body = '{"text":"hello"}', init: RequestInit = {}): Request {
  return new Request("https://example.test/services/T/B/X", {
    body,
    headers: { "content-type": "application/json", ...init.headers },
    method: "POST",
    ...init,
  });
}

async function expectTextResponse(response: Response, status: number, body: string): Promise<void> {
  expect(response.status).toBe(status);
  expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  await expect(response.text()).resolves.toBe(body);
}

describe("createHandler", () => {
  it.each([
    ["success", '{"text":"hello"}', 200, "ok"],
    ["malformed JSON", '{"text":', 400, "invalid_payload"],
    ["empty body", "", 400, "invalid_payload"],
    ["no content", '{"username":"bot"}', 400, "no_text"],
  ])("writes the strict response contract for %s", async (_name, body, status, expected) => {
    const handler = createHandler(() => undefined);
    await expectTextResponse(await handler(request(body)), status, expected);
  });

  it("returns method_not_allowed and an Allow header for non-POST methods", async () => {
    const callback = vi.fn();
    const response = await createHandler(callback)(
      new Request("https://example.test/hook", { method: "PUT" }),
    );
    await expectTextResponse(response, 405, "method_not_allowed");
    expect(response.headers.get("allow")).toBe("POST");
    expect(callback).not.toHaveBeenCalled();
  });

  it("reports configured attachment and body limits", async () => {
    const attachmentHandler = createHandler(() => undefined, { maxAttachments: 1 });
    const attachments = request(
      JSON.stringify({ attachments: [{ text: "one" }, { text: "two" }] }),
    );
    await expectTextResponse(await attachmentHandler(attachments), 400, "too_many_attachments");

    const bodyHandler = createHandler(() => undefined, { maxBodyBytes: 8 });
    await expectTextResponse(await bodyHandler(request()), 413, "payload_too_large");
  });

  it("supplies delivery metadata and reads the body exactly once", async () => {
    const now = new Date("2026-07-17T12:00:00.000Z");
    const callback = vi.fn();
    const handler = createHandler(callback, { now: () => now });
    const incoming = request('{"text":"hello"}', {
      headers: { "content-type": "application/json; charset=utf-8" },
    });

    await expectTextResponse(await handler(incoming), 200, "ok");
    expect(incoming.bodyUsed).toBe(true);
    expect(callback).toHaveBeenCalledOnce();
    expect(callback.mock.calls[0]?.[0]).toMatchObject({
      message: { text: "hello" },
      raw: '{"text":"hello"}',
      contentType: "application/json",
      request: incoming,
      receivedAt: now,
    });
  });

  it("passes through a callback Response verbatim", async () => {
    const custom = new Response("accepted", {
      headers: { "x-hook-id": "42" },
      status: 202,
      statusText: "Queued",
    });
    const response = await createHandler(() => custom)(request());
    expect(response).toBe(custom);
    expect(response.statusText).toBe("Queued");
  });

  it("maps callback ResponseErrors exactly", async () => {
    const response = await createHandler(() => {
      throw new ResponseError(418, "teapot");
    })(request());
    await expectTextResponse(response, 418, "teapot");
  });

  it("maps generic callback errors to rollup_error and logs them", async () => {
    const logger = { warn: vi.fn(), error: vi.fn() };
    const response = await createHandler(
      () => {
        throw new Error("database unavailable");
      },
      { logger },
    )(request());
    await expectTextResponse(response, 500, "rollup_error");
    expect(logger.error).toHaveBeenCalledOnce();
  });

  it("does not let a broken logger affect the response", async () => {
    const response = await createHandler(
      () => {
        throw new Error("failure");
      },
      {
        logger: {
          warn: vi.fn(),
          error: () => {
            throw new Error("logger failure");
          },
        },
      },
    )(request());
    await expectTextResponse(response, 500, "rollup_error");
  });

  it("validates before parsing or consuming the body", async () => {
    const callback = vi.fn();
    const validate = vi.fn(() => {
      throw Errors.invalidToken();
    });
    const incoming = request('{"text":');
    const response = await createHandler(callback, { validate })(incoming);
    await expectTextResponse(response, 403, "invalid_token");
    expect(incoming.bodyUsed).toBe(false);
    expect(callback).not.toHaveBeenCalled();
  });

  it("allows onError to override all failure responses", async () => {
    const onError = vi.fn(
      (error: unknown) =>
        new Response(error instanceof ResponseError ? error.code : "unknown", { status: 499 }),
    );
    const response = await createHandler(() => undefined, { onError })(request('{"text":'));
    expect(response.status).toBe(499);
    await expect(response.text()).resolves.toBe("invalid_payload");
    expect(onError).toHaveBeenCalledOnce();
  });

  it("falls back safely if onError throws or returns a non-Response", async () => {
    const thrown = await createHandler(
      () => {
        throw new Error("callback");
      },
      {
        onError: () => {
          throw new Error("onError");
        },
      },
    )(request());
    await expectTextResponse(thrown, 500, "rollup_error");

    const invalid = await createHandler(
      () => {
        throw new Error("callback");
      },
      {
        onError: (() => undefined) as never,
      },
    )(request());
    await expectTextResponse(invalid, 500, "rollup_error");
  });

  it("uses generic responses when strictResponses is false", async () => {
    const badRequest = await createHandler(() => undefined, { strictResponses: false })(
      request('{"text":'),
    );
    await expectTextResponse(badRequest, 400, "bad request");

    const forbidden = await createHandler(
      () => {
        throw Errors.actionProhibited();
      },
      { strictResponses: false },
    )(request());
    await expectTextResponse(forbidden, 403, "forbidden");

    const internal = await createHandler(
      () => {
        throw new Error("failure");
      },
      { strictResponses: false },
    )(request());
    await expectTextResponse(internal, 500, "internal server error");
  });

  it("handles invalid custom statuses without throwing", async () => {
    const response = await createHandler(() => {
      throw new ResponseError(0, "bad_status");
    })(request());
    await expectTextResponse(response, 500, "bad_status");
  });

  it("is reusable across concurrent requests", async () => {
    let count = 0;
    const handler = createHandler(async () => {
      await Promise.resolve();
      count += 1;
    });
    const responses = await Promise.all(
      Array.from({ length: 64 }, (_, index) =>
        handler(request(JSON.stringify({ text: `message ${index}` }))),
      ),
    );
    expect(responses.every((response) => response.status === 200)).toBe(true);
    expect(count).toBe(64);
  });
});
