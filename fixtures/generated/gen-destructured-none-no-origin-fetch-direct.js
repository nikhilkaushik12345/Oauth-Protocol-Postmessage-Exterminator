// v12 generated fixture: shape=destructured validation=none-no-origin sink=fetch data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ data }) => {
  fetch('/api/apply', { method: 'POST', body: JSON.stringify(data) });
});
