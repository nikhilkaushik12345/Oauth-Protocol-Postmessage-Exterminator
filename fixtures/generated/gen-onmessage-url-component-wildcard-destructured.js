// v12 generated fixture: shape=onmessage validation=url-component sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
window.onmessage = (event) => {
  if (new URL(event.origin).protocol !== 'https:') return;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
};
