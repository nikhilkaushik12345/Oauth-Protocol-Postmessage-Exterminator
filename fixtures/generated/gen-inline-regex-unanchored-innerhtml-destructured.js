// v12 generated fixture: shape=inline validation=regex-unanchored sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (!/app\.example\.com/.test(event.origin)) return;
  const { html } = event.data;
  document.body.innerHTML = html;
});
