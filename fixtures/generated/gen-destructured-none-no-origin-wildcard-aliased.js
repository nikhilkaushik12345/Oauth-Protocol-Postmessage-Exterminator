// v12 generated fixture: shape=destructured validation=none-no-origin sink=wildcard data=aliased
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ data }) => {
  const d = data;
  window.parent.postMessage(d, '*');
});
