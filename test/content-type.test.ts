import { describe, expect, it } from "vitest";
import { decodeBody, mediaType } from "../src/content-type";

describe("mediaType", () => {
  it.each([
    ["application/json", "application/json"],
    ["Application/JSON; Charset=UTF-8", "application/json"],
    [" application/x-www-form-urlencoded ; charset=utf-8", "application/x-www-form-urlencoded"],
    ["", ""],
  ])("normalizes %j", (input, expected) => {
    expect(mediaType(input)).toBe(expected);
  });
});

describe("decodeBody", () => {
  it("leaves non-form bodies unchanged", () => {
    expect(decodeBody("text/plain", '{"text":"hello"}', true)).toBe('{"text":"hello"}');
  });

  it("extracts a legacy form payload", () => {
    expect(
      decodeBody(
        "application/x-www-form-urlencoded",
        "payload=%7B%22text%22%3A%22hello%22%7D",
        true,
      ),
    ).toBe('{"text":"hello"}');
  });

  it("returns an empty value for disabled or missing form payloads", () => {
    expect(decodeBody("application/x-www-form-urlencoded", "payload=%7B%7D", false)).toBe("");
    expect(decodeBody("application/x-www-form-urlencoded", "other=value", true)).toBe("");
  });
});
