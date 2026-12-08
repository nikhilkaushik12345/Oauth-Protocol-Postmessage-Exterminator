// v12 generated fixture: shape=inline validation=allowlist-some sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com'];
window.addEventListener('message', (event) => {
  if (!ALLOWED.some((a) => a === event.origin)) return;
  document.body.innerHTML = event.data.html;
});
