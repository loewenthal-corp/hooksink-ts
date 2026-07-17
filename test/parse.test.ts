import { describe, expect, it } from "vitest";
import { ResponseError } from "../src/errors";
import { parse, parseBody } from "../src/parse";

const richPayload = JSON.stringify({
  text: "deploy finished",
  blocks: [{ type: "section", text: { type: "mrkdwn", text: "*deploy finished*" } }],
  attachments: [{ fallback: "fallback text", text: "attachment text", color: "good" }],
  username: "ci",
  channel: "#deploys",
});

function expectResponseError(code: string, status = 400): (error: unknown) => boolean {
  return (error: unknown): boolean =>
    error instanceof ResponseError && error.code === code && error.status === status;
}

describe("parseBody", () => {
  it("round-trips JSON blocks, attachments, and top-level fields", () => {
    const message = parseBody("application/json", richPayload);
    expect(message).toMatchObject({ text: "deploy finished", username: "ci", channel: "#deploys" });
    expect(message.blocks).toHaveLength(1);
    expect(message.attachments?.[0]).toMatchObject({ text: "attachment text", color: "good" });
  });

  it("parses form bodies identically", () => {
    const form = new URLSearchParams({ payload: richPayload }).toString();
    expect(parseBody("application/x-www-form-urlencoded", form)).toEqual(
      parseBody("application/json", richPayload),
    );
  });

  it.each([
    ["application/json; charset=utf-8", '{"text":"hello"}'],
    ["", '{"text":"hello"}'],
    ["text/plain", '{"text":"hello"}'],
  ])("leniently parses content type %j", (contentType, body) => {
    expect(parseBody(contentType, body).text).toBe("hello");
  });

  it.each([
    ["blocks", '{"blocks":[{"type":"divider"}]}'],
    ["attachments", '{"attachments":[{"text":"attachment only"}]}'],
  ])("accepts a payload containing only %s", (_name, body) => {
    expect(parseBody("application/json", body)).toEqual(JSON.parse(body));
  });

  it.each(["", " \n\t ", '{"text":', "null", "[]", '"text"'])(
    "rejects unparsable or non-object payload %j",
    (body) => {
      expect(() => parseBody("application/json", body)).toThrowError("invalid_payload");
    },
  );

  it.each([
    '{"text":3}',
    '{"blocks":{}}',
    '{"attachments":{}}',
    '{"mrkdwn":"false","text":"hello"}',
    '{"response_type":"public","text":"hello"}',
  ])("rejects invalid known top-level fields in %s", (body) => {
    expect(() => parseBody("application/json", body)).toThrowError("invalid_payload");
  });

  it("rejects an absent form payload and disabled form decoding", () => {
    expect(() => parseBody("application/x-www-form-urlencoded", "other=value")).toThrowError(
      "invalid_payload",
    );
    expect(() =>
      parseBody("application/x-www-form-urlencoded", "payload=%7B%22text%22%3A%22x%22%7D", {
        formEncoded: false,
      }),
    ).toThrowError("invalid_payload");
  });

  it("requires text, a non-empty blocks array, or a non-empty attachments array", () => {
    expect(() => parseBody("application/json", '{"username":"bot"}')).toThrowError("no_text");
    expect(() =>
      parseBody("application/json", '{"text":"  ","blocks":[],"attachments":[]}'),
    ).toThrowError("no_text");
  });

  it("enforces the default and configurable attachment limits", () => {
    const body = JSON.stringify({
      attachments: Array.from({ length: 101 }, () => ({ text: "x" })),
    });
    expect(() => parseBody("application/json", body)).toThrowError("too_many_attachments");
    expect(parseBody("application/json", body, { maxAttachments: 0 }).attachments).toHaveLength(
      101,
    );
    expect(parseBody("application/json", body, { maxAttachments: -1 }).attachments).toHaveLength(
      101,
    );
  });

  it("preserves unknown keys and absent-vs-false mrkdwn semantics", () => {
    const withFalse = parseBody(
      "application/json",
      '{"text":"hello","mrkdwn":false,"future_field":{"nested":true},"retry_count":3}',
    );
    expect(withFalse.mrkdwn).toBe(false);
    expect("mrkdwn" in withFalse).toBe(true);
    expect(withFalse.future_field).toEqual({ nested: true });
    expect(withFalse.retry_count).toBe(3);

    const absent = parseBody("application/json", '{"text":"hello"}');
    expect("mrkdwn" in absent).toBe(false);
  });
});

describe("parse", () => {
  it("parses POST requests", async () => {
    const message = await parse(
      new Request("https://example.test/hook", {
        body: '{"text":"hello"}',
        headers: { "content-type": "application/json" },
        method: "POST",
      }),
    );
    expect(message.text).toBe("hello");
  });

  it("rejects non-POST requests before reading the body", async () => {
    const request = new Request("https://example.test/hook");
    await expect(parse(request)).rejects.toSatisfy(expectResponseError("method_not_allowed", 405));
    expect(request.bodyUsed).toBe(false);
  });

  it("enforces byte limits from content-length and while streaming", async () => {
    const declared = new Request("https://example.test/hook", {
      body: '{"text":"hello"}',
      headers: { "content-length": "200" },
      method: "POST",
    });
    await expect(parse(declared, { maxBodyBytes: 10 })).rejects.toSatisfy(
      expectResponseError("payload_too_large", 413),
    );
    expect(declared.bodyUsed).toBe(false);

    const streamed = new Request("https://example.test/hook", {
      body: '{"text":"💥"}',
      method: "POST",
    });
    await expect(parse(streamed, { maxBodyBytes: 14 })).rejects.toSatisfy(
      expectResponseError("payload_too_large", 413),
    );
  });

  it("can disable the body limit", async () => {
    const request = new Request("https://example.test/hook", {
      body: JSON.stringify({ text: "x".repeat(100) }),
      method: "POST",
    });
    await expect(parse(request, { maxBodyBytes: 0 })).resolves.toMatchObject({
      text: "x".repeat(100),
    });
  });

  it("maps stream read failures to invalid_payload", async () => {
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error("socket closed"));
      },
    });
    const request = new Request("https://example.test/hook", {
      body,
      duplex: "half",
      method: "POST",
    } as RequestInit & { duplex: "half" });
    await expect(parse(request)).rejects.toSatisfy(expectResponseError("invalid_payload"));
  });
});
