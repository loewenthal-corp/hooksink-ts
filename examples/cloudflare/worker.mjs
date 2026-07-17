import { createHandler } from "@loewenthal-corp/hooksink";

const handler = createHandler((delivery) => {
  console.log(delivery.message);
});

export default { fetch: handler };
