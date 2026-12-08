// v12 generated fixture: shape=onmessage validation=none-reads-origin sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  const checkedOrigin = event.origin;
  const { token } = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
};
