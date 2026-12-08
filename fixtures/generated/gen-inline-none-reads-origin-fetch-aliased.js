// v12 generated fixture: shape=inline validation=none-reads-origin sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  const checkedOrigin = event.origin;
  const d = event.data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
});
