// v12 generated fixture: shape=onmessage validation=allowlist-includes sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];
window.onmessage = (event) => {
  if (!ALLOWED.includes(event.origin)) return;
  const { html } = event.data;
  document.body.innerHTML = html;
};
