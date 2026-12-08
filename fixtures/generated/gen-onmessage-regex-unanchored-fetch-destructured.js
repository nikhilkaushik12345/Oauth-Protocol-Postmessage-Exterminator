// v12 generated fixture: shape=onmessage validation=regex-unanchored sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (!/app\.example\.com/.test(event.origin)) return;
  const { token } = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
};
