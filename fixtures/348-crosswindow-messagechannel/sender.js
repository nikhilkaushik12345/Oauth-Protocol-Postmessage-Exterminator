// v10 fixture 348: sender half — posts the code on port1.
import { port1 } from './channel.js';
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  port1.postMessage({ code: event.data.code });
});
