// v12 generated fixture: shape=wrapper validation=regex-anchored sink=innerhtml data=direct
// Ground truth is the construction parameter, not a hand label.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
  document.body.innerHTML = event.data.html;
}
registerMessageHandler(handleAuth);
