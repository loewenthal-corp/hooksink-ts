import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import Fastify from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { expressMiddleware } from "../src/adapters/express";
import { fastifyHooksink } from "../src/adapters/fastify";
import { toNodeListener } from "../src/adapters/node";
import { createHandler } from "../src/handler";

const closeCallbacks: Array<() => Promise<void>> = [];

afterEach(async () => {
  await Promise.all(closeCallbacks.splice(0).map((close) => close()));
});

describe("Node adapter", () => {
  it("serves a Fetch handler through node:http", async () => {
    let path = "";
    const handler = createHandler((delivery) => {
      path = new URL(delivery.request.url).pathname;
    });
    const server = createServer(toNodeListener(handler));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    closeCallbacks.push(() => new Promise((resolve) => server.close(() => resolve())));
    const address = server.address() as AddressInfo;

    const response = await fetch(`http://127.0.0.1:${address.port}/services/T/B/X`, {
      body: '{"text":"hello"}',
      headers: { "content-type": "application/json" },
      method: "POST",
    });
    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe("ok");
    expect(path).toBe("/services/T/B/X");
  });

  it("contains unexpected adapter failures", async () => {
    const server = createServer(
      toNodeListener(() => {
        throw new Error("outside hooksink");
      }),
    );
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    closeCallbacks.push(() => new Promise((resolve) => server.close(() => resolve())));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/hook`, { method: "POST" });
    expect(response.status).toBe(500);
    await expect(response.text()).resolves.toBe("rollup_error");
  });
});

describe("Express adapter", () => {
  it("preserves the original Express route URL", async () => {
    let path = "";
    const app = express();
    app.post(
      "/hook/:id",
      expressMiddleware(
        createHandler((delivery) => {
          path = new URL(delivery.request.url).pathname;
        }),
      ),
    );
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    closeCallbacks.push(() => new Promise((resolve) => server.close(() => resolve())));
    const address = server.address() as AddressInfo;

    const response = await fetch(`http://127.0.0.1:${address.port}/hook/tenant-42`, {
      body: '{"text":"hello"}',
      headers: { "content-type": "application/json" },
      method: "POST",
    });
    expect(response.status).toBe(200);
    expect(path).toBe("/hook/tenant-42");
  });
});

describe("Fastify adapter", () => {
  it("registers an encapsulated raw-body route", async () => {
    let raw = "";
    const fastify = Fastify();
    await fastify.register(fastifyHooksink, {
      handler: createHandler((delivery) => {
        raw = delivery.raw;
      }),
      path: "/hook/:id",
    });
    closeCallbacks.push(() => fastify.close());

    const response = await fastify.inject({
      method: "POST",
      url: "/hook/tenant-42",
      headers: { "content-type": "application/json; charset=utf-8" },
      payload: '{"text":"hello"}',
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe("ok");
    expect(raw).toBe('{"text":"hello"}');

    const methodResponse = await fastify.inject({ method: "GET", url: "/hook/tenant-42" });
    expect(methodResponse.statusCode).toBe(405);
    expect(methodResponse.body).toBe("method_not_allowed");
    expect(methodResponse.headers.allow).toBe("POST");
  });
});
