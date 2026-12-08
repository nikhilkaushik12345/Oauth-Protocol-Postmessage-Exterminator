// v12 generated fixture: shape=onmessage validation=regex-unanchored sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (!/app\.example\.com/.test(event.origin)) return;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
};
