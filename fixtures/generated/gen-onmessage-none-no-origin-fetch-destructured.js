// v12 generated fixture: shape=onmessage validation=none-no-origin sink=fetch data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  const { token } = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(token) });
};
