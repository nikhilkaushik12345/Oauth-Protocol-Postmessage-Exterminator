// v12 generated fixture: shape=inline validation=allowlist-includes sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
window.addEventListener('message', (event) => {
  if (!ALLOWED.includes(event.origin)) return;
  const { html } = event.data;
  document.body.innerHTML = html;
});
