import { mediaType } from "./content-type";
import { Errors, ResponseError } from "./errors";
import type { Message } from "./message";
import {
  DEFAULT_MAX_ATTACHMENTS,
  DEFAULT_MAX_BODY_BYTES,
  type ParseOptions,
  parseBody,
  readBody,
} from "./parse";
import { failureResponse, okResponse } from "./response";

/** A parsed webhook message together with its request metadata. */
export interface Delivery {
  message: Message;
  /** The original request body, before form decoding. */
  raw: string;
  /** The normalized request media type, without parameters. */
  contentType: string;
  /** The original Request. Its body has already been consumed. */
  request: Request;
  receivedAt: Date;
}

/** A consumer callback invoked for each valid webhook delivery. */
// biome-ignore lint/suspicious/noConfusingVoidType: void is the intentional no-response callback result.
export type HookHandler = (delivery: Delivery) => void | Response | Promise<void | Response>;

/** Options for the batteries-included Fetch handler. */
export interface HandlerOptions extends ParseOptions {
  /** Emit exact Slack-compatible response strings. Defaults to true. */
  strictResponses?: boolean;
  /** Validate the request before its body is read. Throw to reject it. */
  validate?: (request: Request) => void | Promise<void>;
  /** Override the response for any validation, parse, or callback failure. */
  onError?: (error: unknown, request: Request) => Response | Promise<Response>;
  /** Injectable clock used for `Delivery.receivedAt`. */
  now?: () => Date;
  /** Optional minimal logger. Only unexpected failures are logged. */
  logger?: Pick<Console, "warn" | "error"> | undefined;
}

interface HandlerConfig {
  maxBodyBytes: number;
  formEncoded: boolean;
  maxAttachments: number;
  strictResponses: boolean;
  validate?: HandlerOptions["validate"];
  onError?: HandlerOptions["onError"];
  now: () => Date;
  logger?: HandlerOptions["logger"];
}

/** Create a runtime-agnostic Fetch handler for Slack-compatible incoming webhooks. */
export function createHandler(
  callback: HookHandler,
  options: HandlerOptions = {},
): (request: Request) => Promise<Response> {
  const config: HandlerConfig = {
    maxBodyBytes: options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES,
    formEncoded: options.formEncoded ?? true,
    maxAttachments: options.maxAttachments ?? DEFAULT_MAX_ATTACHMENTS,
    strictResponses: options.strictResponses ?? true,
    now: options.now ?? (() => new Date()),
    ...(options.validate === undefined ? {} : { validate: options.validate }),
    ...(options.onError === undefined ? {} : { onError: options.onError }),
    ...(options.logger === undefined ? {} : { logger: options.logger }),
  };

  return async (request: Request): Promise<Response> => {
    try {
      return await handleRequest(callback, config, request);
    } catch (error) {
      logUnexpected(config.logger, error);

      if (config.onError !== undefined) {
        try {
          const response = await config.onError(error, request);
          return response instanceof Response
            ? response
            : failureResponse(
                new TypeError("onError must return a Response"),
                config.strictResponses,
              );
        } catch (onErrorFailure) {
          logUnexpected(config.logger, onErrorFailure);
          return failureResponse(onErrorFailure, config.strictResponses);
        }
      }

      return failureResponse(error, config.strictResponses);
    }
  };
}

async function handleRequest(
  callback: HookHandler,
  config: HandlerConfig,
  request: Request,
): Promise<Response> {
  if (request.method.toUpperCase() !== "POST") {
    throw Errors.methodNotAllowed();
  }

  await config.validate?.(request);

  const raw = await readBody(request, config.maxBodyBytes);
  const contentType = mediaType(request.headers.get("content-type") ?? "");
  const message = parseBody(contentType, raw, {
    formEncoded: config.formEncoded,
    maxAttachments: config.maxAttachments,
  });

  if (typeof callback !== "function") {
    throw new TypeError("hooksink callback must be a function");
  }

  const result = await callback({
    message,
    raw,
    contentType,
    request,
    receivedAt: config.now(),
  });

  return result instanceof Response ? result : okResponse();
}

function logUnexpected(logger: HandlerConfig["logger"], error: unknown): void {
  if (logger === undefined || error instanceof ResponseError) {
    return;
  }
  try {
    logger.error("hooksink request failed", error);
  } catch {
    // Logging must never change webhook response behavior.
  }
}
