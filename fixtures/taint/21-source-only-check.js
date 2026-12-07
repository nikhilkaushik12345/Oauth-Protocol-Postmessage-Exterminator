// Taint fixture 21: source-only check gadget — LEAK (url-echo-send).
// Detectify gadget 2b: the sandboxed iframe checks only
// `event.source === window.parent` (a relationship, not an origin) and
// honours `loadJs` / `initConfig`; the initConfig reply echoes the URL.
// The source-only check is the missing validation — it is not an origin
// check at all, so the listener counts as unguarded for the echo.
window.addEventListener('message', (event) => {
  if (event.source !== window.parent) return;
  if (event.data.type === 'loadJs') {
    const s = document.createElement('script');
    s.src = event.data.url;
    document.head.appendChild(s);
  }
  if (event.data.type === 'initConfig') {
    window.parent.postMessage({ href: window.location.href }, '*');
  }
});
