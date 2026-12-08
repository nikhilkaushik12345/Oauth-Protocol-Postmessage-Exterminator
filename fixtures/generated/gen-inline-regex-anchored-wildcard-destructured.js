// v12 generated fixture: shape=inline validation=regex-anchored sink=wildcard data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
  const { token } = event.data;
  window.parent.postMessage(token, '*');
});
