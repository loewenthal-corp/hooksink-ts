import { describe, expect, it } from "vitest";
import { Errors, ResponseError } from "../src/errors";

describe("ResponseError", () => {
  it("exposes the supplied response contract", () => {
    const error = new ResponseError(418, "teapot");
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("ResponseError");
    expect(error.message).toBe("teapot");
    expect(error.status).toBe(418);
    expect(error.code).toBe("teapot");
  });

  it("constructs every standard and state-dependent error", () => {
    expect(Object.values(Errors).map((makeError) => makeError().code)).toEqual([
      "invalid_payload",
      "no_text",
      "too_many_attachments",
      "payload_too_large",
      "method_not_allowed",
      "rollup_error",
      "channel_is_archived",
      "no_team",
      "no_service",
      "no_service_id",
      "team_disabled",
      "action_prohibited",
      "posting_to_general_channel_denied",
      "invalid_token",
      "no_active_hooks",
    ]);
  });
});
