// TRAP: the forward is resolved (the callee IS the handler), but the
// callee never checks the origin — resolving the forward does not launder
// the missing validation.
window.addEventListener('message', (e) => handleMessage(e));
function handleMessage(event) {
  document.body.innerHTML = event.data.html;
}
