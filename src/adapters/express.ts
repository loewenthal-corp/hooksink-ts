import type { RequestHandler } from "express";
import type { FetchHandler } from "./node";
import { toNodeListener } from "./node";

/** Adapt a Fetch handler for an Express route. Register it before body parsers. */
export function expressMiddleware(handler: FetchHandler): RequestHandler {
  const listener = toNodeListener(handler);
  return (request, response): void => {
    listener(request, response);
  };
}
