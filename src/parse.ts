import { decodeBody } from "./content-type";
import { Errors, ResponseError } from "./errors";
import type { Message } from "./message";

/** Default maximum request body size: one mebibyte. */
export const DEFAULT_MAX_BODY_BYTES = 1_048_576;

/** Default attachment limit, matching Slack incoming webhooks. */
export const DEFAULT_MAX_ATTACHMENTS = 100;

/** Options supported by the pure body parser. */
export interface ParseBodyOptions {
  /** Accept legacy `payload=<json>` form bodies. Defaults to true. */
  formEncoded?: boolean;
  /** Maximum attachment count. Zero or a negative value disables the limit. */
  maxAttachments?: number;
}

/** Options supported by the Fetch Request parser. */
export interface ParseOptions extends ParseBodyOptions {
  /** Maximum request body bytes. Zero or a negative value disables the limit. */
  maxBodyBytes?: number;
}

const stringFields = ["text", "username", "icon_emoji", "icon_url", "channel"] as const;

/** Parse a Slack-compatible body without depending on Fetch or Node APIs. */
export function parseBody(
  contentType: string,
  body: string,
  options: ParseBodyOptions = {},
): Message {
  const decoded = decodeBody(contentType, body, options.formEncoded ?? true);
  if (decoded.trim() === "") {
    throw Errors.invalidPayload();
  }

  let value: unknown;
  try {
    value = JSON.parse(decoded);
  } catch {
    throw Errors.invalidPayload();
  }

  if (!isRecord(value) || !hasValidTopLevelFields(value)) {
    throw Errors.invalidPayload();
  }

  const message = value as Message;
  const maxAttachments = options.maxAttachments ?? DEFAULT_MAX_ATTACHMENTS;
  if (maxAttachments > 0 && (message.attachments?.length ?? 0) > maxAttachments) {
    throw Errors.tooManyAttachments();
  }

  const hasText = message.text?.trim() !== "" && message.text !== undefined;
  const hasBlocks = (message.blocks?.length ?? 0) > 0;
  const hasAttachments = (message.attachments?.length ?? 0) > 0;
  if (!hasText && !hasBlocks && !hasAttachments) {
    throw Errors.noText();
  }

  return message;
}

/** Read and parse a POST Fetch Request. The body is consumed exactly once. */
export async function parse(request: Request, options: ParseOptions = {}): Promise<Message> {
  if (request.method.toUpperCase() !== "POST") {
    throw Errors.methodNotAllowed();
  }

  const body = await readBody(request, options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES);
  return parseBody(request.headers.get("content-type") ?? "", body, options);
}

/** @internal Read a Fetch body incrementally so the configured byte limit is enforced while reading. */
export async function readBody(request: Request, maxBodyBytes: number): Promise<string> {
  const contentLength = Number(request.headers.get("content-length"));
  if (maxBodyBytes > 0 && Number.isFinite(contentLength) && contentLength > maxBodyBytes) {
    throw Errors.payloadTooLarge();
  }

  if (request.body === null) {
    return "";
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      total += value.byteLength;
      if (maxBodyBytes > 0 && total > maxBodyBytes) {
        await reader.cancel();
        throw Errors.payloadTooLarge();
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
  } catch (error) {
    if (error instanceof ResponseError) {
      throw error;
    }
    throw Errors.invalidPayload();
  } finally {
    reader.releaseLock();
  }

  return parts.join("");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasValidTopLevelFields(value: Record<string, unknown>): boolean {
  for (const field of stringFields) {
    if (value[field] !== undefined && typeof value[field] !== "string") {
      return false;
    }
  }

  if (value.blocks !== undefined && !Array.isArray(value.blocks)) {
    return false;
  }
  if (value.attachments !== undefined && !Array.isArray(value.attachments)) {
    return false;
  }
  if (value.mrkdwn !== undefined && typeof value.mrkdwn !== "boolean") {
    return false;
  }
  if (
    value.response_type !== undefined &&
    value.response_type !== "ephemeral" &&
    value.response_type !== "in_channel"
  ) {
    return false;
  }
  return true;
}
