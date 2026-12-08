// v12 generated fixture: shape=inline validation=allowlist-some sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com'];
window.addEventListener('message', (event) => {
  if (!ALLOWED.some((a) => a === event.origin)) return;
  const { html } = event.data;
  document.body.innerHTML = html;
});
