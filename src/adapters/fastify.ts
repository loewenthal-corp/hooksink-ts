import type { FastifyPluginAsync } from "fastify";
import type { FetchHandler } from "./node";

/** Options for the Fastify hooksink plugin. */
export interface FastifyHooksinkOptions {
  handler: FetchHandler;
  path: string;
}

/** Register a Fetch hooksink handler as an encapsulated Fastify route. */
export const fastifyHooksink: FastifyPluginAsync<FastifyHooksinkOptions> = async (
  fastify,
  options,
) => {
  fastify.removeAllContentTypeParsers();
  fastify.addContentTypeParser("*", { parseAs: "buffer" }, (_request, body, done) => {
    done(null, body);
  });

  fastify.route({
    method: ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"],
    url: options.path,
    handler: async (request, reply) => {
      const raw = request.raw;
      const protocol = (raw.socket as typeof raw.socket & { encrypted?: boolean }).encrypted
        ? "https"
        : "http";
      const host = raw.headers.host ?? "localhost";
      const headers = new Headers();
      for (const [name, value] of Object.entries(raw.headers)) {
        if (Array.isArray(value)) {
          for (const item of value) {
            headers.append(name, item);
          }
        } else if (value !== undefined) {
          headers.set(name, value);
        }
      }

      const method = raw.method ?? "GET";
      const init: RequestInit = { headers, method };
      if (method !== "GET" && method !== "HEAD" && request.body !== undefined) {
        init.body = request.body as BodyInit;
      }

      const response = await options.handler(
        new Request(new URL(raw.url ?? "/", `${protocol}://${host}`), init),
      );
      reply.code(response.status);
      response.headers.forEach((value, name) => {
        reply.header(name, value);
      });
      return Buffer.from(await response.arrayBuffer());
    },
  });
};
