// v12 generated fixture: shape=onmessage validation=allowlist-has sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = new Set(['https://app.example.com']);
window.onmessage = (event) => {
  if (!ALLOWED.has(event.origin)) return;
  document.body.innerHTML = event.data.html;
};
