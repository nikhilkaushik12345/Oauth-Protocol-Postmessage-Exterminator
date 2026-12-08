// v14 scoped taint (module scope): the forwarder lives in another module.
// main.js imports forward() and passes the tainted code to it; the
// postMessage sink is in code.js. Scope transition: module:main.js ->
// module:code.js (import-call), then code.js -> popup (postMessage).
import { forward } from './code.js';
window.addEventListener('message', (event) => {
  const code = event.data.code;
  forward(code);
});
