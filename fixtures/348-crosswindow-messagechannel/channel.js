// v10 fixture 348: shared MessageChannel module — the two ports
// are exported so the sender and receiver import opposite ends.
const ch = new MessageChannel();
export const port1 = ch.port1;
export const port2 = ch.port2;
