// v12 generated fixture: shape=onmessage validation=allowlist-some sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
const ALLOWED = ['https://app.example.com'];
window.onmessage = (event) => {
  if (!ALLOWED.some((a) => a === event.origin)) return;
  const d = event.data;
  document.body.innerHTML = d.html;
};
