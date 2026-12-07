// Taint fixture 07: SAFE — callback param source, same-origin exchange.
// Tests URLSearchParams source detection with no leak.
const params = new URLSearchParams(window.location.search);
const code = params.get('code');
const state = params.get('state');
if (code && state === 'expected-state') {
  fetch('/token', { method: 'POST', body: JSON.stringify({ code: code }) });
}
