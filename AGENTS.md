# hooksink-ts - agent guide

This repository receives Slack-compatible incoming webhook payloads. It is
parser-first: `parseBody` is the pure primitive, `parse` adapts a Fetch
`Request`, and `createHandler` is optional Fetch sugar.

## Dev loop

Activate the pinned toolchain first:

```sh
source bin/activate-hermit
```

Use Taskfile commands as the front door:

```sh
task do          # full local quality gate
task test        # focused test run
task test::ci    # coverage thresholds
task lint        # Biome, TypeScript, workflows, and spelling
task security    # dependency, secret, and workflow audits
```

Keep Node and framework APIs out of `src/index.ts` and the core modules. Node,
Express, and Fastify integrations belong in their adapter subpath exports.

## Compatibility

The package supports Node 18.18+ and standards-based Fetch runtimes. Hermit
pins Node 22 for development, while CI runs the built core on Node 18 and Bun.
Do not use post-Node-18 runtime APIs without an adapter-local fallback.

## Release

Release automation uses release-please in manifest mode. Conventional commits
on `main` drive changelog and GitHub Release creation.
