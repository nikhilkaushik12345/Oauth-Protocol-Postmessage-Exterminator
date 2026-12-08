// v12 generated fixture: shape=onmessage validation=url-component sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (new URL(event.origin).protocol !== 'https:') return;
  window.parent.postMessage(event.data, '*');
};
