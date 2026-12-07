// v8 left-open, resolved: named forwarding wrapper, guard in the callee.
function onMessage(e) { handleMessage(e); }
function handleMessage(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
window.addEventListener('message', onMessage);
