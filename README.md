# hooksink-ts

Receive Slack-compatible incoming webhooks in TypeScript.

`hooksink-ts` is the server side of Slack's incoming-webhook format. It lets you
mint URLs that third-party tools already know how to call, accepts the same JSON
or legacy `payload=<json>` form body they would send to `hooks.slack.com`, and
turns the payload into typed values you can route, store, or transform.

It is not a Slack client, does not post messages to Slack, and does not mock the
Slack Web API.

## Install

```sh
npm install @loewenthal-corp/hooksink
```

The core uses standard Web APIs and has no runtime dependencies. `@slack/types`
provides the Block Kit and attachment types without adding runtime code.

## Handler

`createHandler` returns a Fetch handler, so the same function runs on Node 18+,
Bun, Deno, Cloudflare Workers, and edge runtimes:

```ts
import { createHandler } from "@loewenthal-corp/hooksink";

const handler = createHandler(async (delivery) => {
  const { pathname } = new URL(delivery.request.url);
  console.log(
    `from ${pathname}: ${delivery.message.text} ` +
      `(${delivery.message.blocks?.length ?? 0} blocks)`,
  );
});
```

Returning nothing emits `200 ok`. Return a `Response` for complete control, or
throw a `ResponseError` to emit an exact status and plain-text body:

```ts
import { Errors, createHandler } from "@loewenthal-corp/hooksink";

const handler = createHandler((delivery) => {
  if (new URL(delivery.request.url).pathname !== "/hook/expected-tenant") {
    throw Errors.invalidToken();
  }
});
```

Use the `validate` option when a path token or header should be checked before
the body is read:

```ts
const handler = createHandler(consumeDelivery, {
  maxBodyBytes: 1_048_576,
  maxAttachments: 100,
  validate(request) {
    if (request.headers.get("authorization") !== `Bearer ${process.env.HOOK_TOKEN}`) {
      throw Errors.invalidToken();
    }
  },
});
```

## Parse only

Use `parse` when you own the HTTP handler and response mapping:

```ts
import { ResponseError, parse } from "@loewenthal-corp/hooksink";

export async function myHandler(request: Request): Promise<Response> {
  try {
    const message = await parse(request);
    await enqueue(message);
    return new Response("ok");
  } catch (error) {
    if (error instanceof ResponseError) {
      return new Response(error.code, { status: error.status });
    }
    throw error;
  }
}
```

For non-HTTP code, call the pure parser directly:

```ts
import { parseBody } from "@loewenthal-corp/hooksink";

const message = parseBody("application/json", '{"text":"build passed"}');
```

## Runtime matrix

| Runtime or framework | Integration |
| --- | --- |
| Bun | `Bun.serve({ fetch: handler })` |
| Deno | `Deno.serve(handler)` |
| Cloudflare Workers | `export default { fetch: handler }` |
| Vercel or edge | Export or call `handler(request)` from the route |
| Node 18+ | `createServer(toNodeListener(handler))` from the `/node` export |
| Express | `expressMiddleware(handler)` from the `/express` export |
| Fastify | Register `fastifyHooksink` from the `/fastify` export |

### Node

```ts
import { createServer } from "node:http";
import { createHandler } from "@loewenthal-corp/hooksink";
import { toNodeListener } from "@loewenthal-corp/hooksink/node";

createServer(toNodeListener(createHandler(consumeDelivery))).listen(3000);
```

### Express

Register the adapter before JSON or form body-parsing middleware so it receives
the original body:

```ts
import express from "express";
import { createHandler } from "@loewenthal-corp/hooksink";
import { expressMiddleware } from "@loewenthal-corp/hooksink/express";

const app = express();
app.post("/hook/:id", expressMiddleware(createHandler(consumeDelivery)));
```

### Fastify

The plugin is encapsulated and installs a raw-body parser only inside its
registration scope:

```ts
import Fastify from "fastify";
import { createHandler } from "@loewenthal-corp/hooksink";
import { fastifyHooksink } from "@loewenthal-corp/hooksink/fastify";

const app = Fastify();
await app.register(fastifyHooksink, {
  handler: createHandler(consumeDelivery),
  path: "/hook/:id",
});
```

Runnable Node, Bun, and Cloudflare examples live under [`examples`](./examples).

## Wire format

Accepted payload shapes:

- `application/json`: raw Slack-compatible JSON.
- `application/x-www-form-urlencoded`: legacy `payload=<url-encoded JSON>`.
- Missing or unexpected content type: parsed leniently as JSON.

Media types are case-insensitive, and parameters such as
`application/json; charset=utf-8` are ignored. Unknown top-level JSON keys stay
on the returned object. An absent `mrkdwn` property remains distinguishable from
`mrkdwn: false`.

Strict handler responses are plain text:

| Condition | Status | Body |
| --- | ---: | --- |
| Success | `200` | `ok` |
| Empty, whitespace-only, malformed, or unparsable payload | `400` | `invalid_payload` |
| No `text`, `blocks`, or `attachments` | `400` | `no_text` |
| More than the attachment limit | `400` | `too_many_attachments` |
| Body over the configured limit | `413` | `payload_too_large` |
| Non-POST request | `405` | `method_not_allowed` |
| Unexpected callback failure | `500` | `rollup_error` |

Empty and whitespace-only bodies intentionally report `invalid_payload`.
Setting `strictResponses: false` replaces parse errors with `400 bad request`
and unexpected failures with a short generic body.

State-dependent Slack errors cannot be inferred by a generic receiver. The
`Errors` object supplies constructors for `channel_is_archived`, `no_team`,
`no_service`, `no_service_id`, `team_disabled`, `action_prohibited`,
`posting_to_general_channel_denied`, `invalid_token`, and `no_active_hooks`.
Applications may also throw `new ResponseError(status, code)` for custom cases.

## Options

| Option | Default | Purpose |
| --- | --- | --- |
| `maxBodyBytes` | `1_048_576` | Incremental request-body limit; `0` disables it |
| `formEncoded` | `true` | Accept legacy `payload=<json>` forms |
| `strictResponses` | `true` | Emit exact Slack-compatible response strings |
| `maxAttachments` | `100` | Attachment limit; `0` disables it |
| `validate` | none | Pre-parse request validation hook |
| `onError` | none | Override any failure response |
| `now` | current time | Injectable delivery clock |
| `logger` | none | Minimal logger for unexpected failures |

## Development

The repository uses Hermit and Taskfile for a pinned, repeatable dev loop:

```sh
source bin/activate-hermit
task init
task do
```

`task do` formats, builds both module formats and declarations, runs Biome and
strict TypeScript checks, tests with coverage thresholds, validates the packed
package, exercises the runtime smoke test, and runs dependency, secret, and
workflow security checks.

## Non-goals

- Sending messages to Slack. Use Slack's client packages for that direction.
- Mocking Web API methods such as `chat.postMessage`.
- Verifying `X-Slack-Signature`; that belongs to Slack Events API receivers.
- OAuth, scopes, token validation, channel binding, or tenant persistence.
- Retries, delivery guarantees, queues, storage, or dashboards.
