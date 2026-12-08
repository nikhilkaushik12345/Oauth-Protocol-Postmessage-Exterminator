// v12 generated fixture: shape=onmessage validation=none-no-origin sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  const d = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
};
