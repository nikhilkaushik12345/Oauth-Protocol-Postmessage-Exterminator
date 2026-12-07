// Taint fixture 23: SAFE — scrub-on-failure sanitiser.
// The error page scrubs the credential from the URL with
// history.replaceState BEFORE any third-party code or gadget can run
// (RFC 9700 §4.2.4, Rosén's recommended fix). The listener is guarded
// and the only send is an addressed ack with no tainted data.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
history.replaceState(null, '', '/error.html');
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  window.parent.postMessage({ type: 'ack' }, window.location.origin);
});
void code;
