import type { IncomingMessage, ServerResponse } from "node:http";
import type { Socket } from "node:net";
import { once } from "node:events";

/** The standard Fetch handler shape accepted by all hooksink adapters. */
export type FetchHandler = (request: Request) => Response | Promise<Response>;

/** Convert a Fetch handler into a Node `http.createServer` listener. */
export function toNodeListener(
  handler: FetchHandler,
): (request: IncomingMessage, response: ServerResponse) => void {
  return (incoming, outgoing): void => {
    void dispatch(handler, incoming, outgoing);
  };
}

async function dispatch(
  handler: FetchHandler,
  incoming: IncomingMessage,
  outgoing: ServerResponse,
): Promise<void> {
  try {
    const request = toRequest(incoming);
    const response = await handler(request);
    await writeResponse(response, outgoing);
  } catch {
    if (!outgoing.headersSent) {
      outgoing.statusCode = 500;
      outgoing.setHeader("content-type", "text/plain; charset=utf-8");
    }
    if (!outgoing.writableEnded) {
      outgoing.end("rollup_error");
    }
  }
}

function toRequest(incoming: IncomingMessage): Request {
  const method = incoming.method ?? "GET";
  const protocol = isEncrypted(incoming.socket) ? "https" : "http";
  const host = incoming.headers.host ?? "localhost";
  const originalUrl = (incoming as IncomingMessage & { originalUrl?: string }).originalUrl;
  const url = new URL(originalUrl ?? incoming.url ?? "/", `${protocol}://${host}`);
  const headers = new Headers();

  for (let index = 0; index < incoming.rawHeaders.length; index += 2) {
    const name = incoming.rawHeaders[index];
    const value = incoming.rawHeaders[index + 1];
    if (name !== undefined && value !== undefined) {
      headers.append(name, value);
    }
  }

  const init: RequestInit & { duplex?: "half" } = { headers, method };
  if (method !== "GET" && method !== "HEAD") {
    init.body = incoming as unknown as BodyInit;
    init.duplex = "half";
  }
  return new Request(url, init);
}

async function writeResponse(response: Response, outgoing: ServerResponse): Promise<void> {
  outgoing.statusCode = response.status;
  if (response.statusText !== "") {
    outgoing.statusMessage = response.statusText;
  }

  response.headers.forEach((value, name) => {
    outgoing.setHeader(name, value);
  });

  if (response.body === null) {
    outgoing.end();
    return;
  }

  const reader = response.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!outgoing.write(Buffer.from(value))) {
        await once(outgoing, "drain");
      }
    }
    outgoing.end();
  } finally {
    reader.releaseLock();
  }
}

function isEncrypted(socket: Socket): boolean {
  return (socket as Socket & { encrypted?: boolean }).encrypted === true;
}
