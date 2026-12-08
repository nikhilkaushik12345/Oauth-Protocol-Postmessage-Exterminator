// v12 generated fixture: shape=destructured validation=none-reads-origin sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ origin, data }) => {
  const checkedOrigin = origin;
  const d = data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
});
