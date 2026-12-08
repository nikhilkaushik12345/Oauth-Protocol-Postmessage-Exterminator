// v12 generated fixture: shape=wrapper validation=regex-unanchored sink=wildcard data=direct
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (!/app\.example\.com/.test(event.origin)) return;
  window.parent.postMessage(event.data, '*');
}
registerMessageHandler(handleAuth);
