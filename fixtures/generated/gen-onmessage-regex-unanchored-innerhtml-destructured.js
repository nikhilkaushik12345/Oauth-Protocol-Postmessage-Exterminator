// v12 generated fixture: shape=onmessage validation=regex-unanchored sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (!/app\.example\.com/.test(event.origin)) return;
  const { html } = event.data;
  document.body.innerHTML = html;
};
