// v12 generated fixture: shape=onmessage validation=regex-unanchored sink=addressed data=direct
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (!/app\.example\.com/.test(event.origin)) return;
  window.parent.postMessage(event.data, 'https://app.example.com');
};
