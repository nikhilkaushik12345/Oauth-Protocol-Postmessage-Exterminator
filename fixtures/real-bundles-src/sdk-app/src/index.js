import { bus } from './bus.js';

// Synthetic SDK-style OAuth receiver: the popup listener validates the
// origin, forwards the event into the bus, and the subscriber renders it.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  bus.emit('auth', event);
});

bus.on('auth', (event) => {
  document.body.innerHTML = event.data.html;
});

export function notifyReady() {
  window.opener.postMessage({ type: 'sdk-ready' }, 'https://app.example.com');
}
