// v12 generated fixture: shape=aliased validation=hostname sink=innerhtml data=aliased
// Ground truth is the construction parameter, not a hand label.
function onMessage(event) {
  const host = new URL(event.origin).hostname;
  if (host !== 'app.example.com') return;
  const d = event.data;
  document.body.innerHTML = d.html;
}
window.addEventListener('message', onMessage);
