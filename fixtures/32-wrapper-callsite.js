function onMessage(handler) {
  window.addEventListener('message', handler);
}
function handle(event) {
  if (event.origin !== 'https://app.example.com') return;
  window.parent.postMessage(event.data, 'https://app.example.com');
}
onMessage(handle);
