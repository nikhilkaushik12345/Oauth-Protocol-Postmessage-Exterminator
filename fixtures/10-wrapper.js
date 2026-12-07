// Fixture: wrapper/helper registration - callback is a parameter, unresolved in this file.
function registerMessageHandler(fn) {
  window.addEventListener('message', fn);
}
function handleAuth(event) {
  if (event.origin !== 'https://app.example.com') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
}
registerMessageHandler(handleAuth);
