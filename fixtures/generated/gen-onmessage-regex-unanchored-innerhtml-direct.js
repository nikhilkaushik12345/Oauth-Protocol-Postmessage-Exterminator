// v12 generated fixture: shape=onmessage validation=regex-unanchored sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (!/app\.example\.com/.test(event.origin)) return;
  document.body.innerHTML = event.data.html;
};
