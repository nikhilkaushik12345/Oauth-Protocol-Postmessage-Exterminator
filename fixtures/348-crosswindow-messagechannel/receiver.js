// v10 fixture 348: receiver half — listens on the paired port2,
// forwards the code wildcard.
import { port2 } from './channel.js';
port2.onmessage = (event) => {
  window.parent.postMessage({ code: event.data.code }, '*');
};
