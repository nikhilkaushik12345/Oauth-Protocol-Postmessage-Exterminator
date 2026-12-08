// v12 generated fixture: shape=destructured validation=none-no-origin sink=fetch data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ data }) => {
  const d = data;
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(d) });
});
