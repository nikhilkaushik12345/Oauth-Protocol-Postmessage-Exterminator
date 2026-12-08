// v12 generated fixture: shape=destructured validation=none-no-origin sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', ({ data }) => {
  window.parent.postMessage(data, '*');
});
