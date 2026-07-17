import { createHandler } from "@loewenthal-corp/hooksink";

const handler = createHandler((delivery) => {
  console.log(delivery.message);
});

Bun.serve({ fetch: handler, port: 3000 });
console.log("hooksink listening on http://localhost:3000");
