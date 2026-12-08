// v12 generated fixture: shape=onmessage validation=none-reads-origin sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  const checkedOrigin = event.origin;
  const d = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
};
