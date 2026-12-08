// v12 generated fixture: shape=onmessage validation=allowlist-has sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = new Set(['https://app.example.com']);
window.onmessage = (event) => {
  if (!ALLOWED.has(event.origin)) return;
  const { html } = event.data;
  document.body.innerHTML = html;
};
