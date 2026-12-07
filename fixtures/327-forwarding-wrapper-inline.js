// v8 left-open, resolved: the registered callback is a single-call
// forward — (e) => handleMessage(e) — and the guard lives in handleMessage.
window.addEventListener('message', (e) => handleMessage(e));
function handleMessage(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
