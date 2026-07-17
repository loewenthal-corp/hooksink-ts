import { createServer } from "node:http";
import { createHandler } from "@loewenthal-corp/hooksink";
import { toNodeListener } from "@loewenthal-corp/hooksink/node";

const handler = createHandler((delivery) => {
  const { pathname } = new URL(delivery.request.url);
  console.log(`from ${pathname}: ${delivery.message.text ?? "(structured message)"}`);
});

createServer(toNodeListener(handler)).listen(3000, () => {
  console.log("hooksink listening on http://localhost:3000");
});
