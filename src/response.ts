import { Errors, ResponseError } from "./errors";

const TEXT_PLAIN = "text/plain; charset=utf-8";

/** @internal Build the default successful Slack response. */
export function okResponse(): Response {
  return textResponse(200, "ok");
}

/** @internal Map any failure to a response without allowing a throw to escape. */
export function failureResponse(error: unknown, strict: boolean): Response {
  const responseError = error instanceof ResponseError ? error : Errors.internal();
  const status = validStatus(responseError.status);
  const headers = responseError.code === "method_not_allowed" ? { allow: "POST" } : undefined;

  if (strict) {
    return textResponse(status, responseError.code || "rollup_error", headers);
  }

  if (
    responseError.code === "invalid_payload" ||
    responseError.code === "no_text" ||
    responseError.code === "too_many_attachments"
  ) {
    return textResponse(400, "bad request", headers);
  }

  if (status >= 500) {
    return textResponse(status, "internal server error", headers);
  }

  return textResponse(status, statusText(status), headers);
}

function textResponse(status: number, body: string, headers?: HeadersInit): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("content-type", TEXT_PLAIN);
  return new Response(body, { headers: responseHeaders, status });
}

function validStatus(status: number): number {
  return Number.isInteger(status) && status >= 200 && status <= 599 ? status : 500;
}

function statusText(status: number): string {
  switch (status) {
    case 400:
      return "bad request";
    case 403:
      return "forbidden";
    case 404:
      return "not found";
    case 405:
      return "method not allowed";
    case 410:
      return "gone";
    case 413:
      return "payload too large";
    default:
      return "error";
  }
}
