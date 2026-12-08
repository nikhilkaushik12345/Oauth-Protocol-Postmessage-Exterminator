// v12 generated fixture: shape=inline validation=hostname sink=innerhtml data=destructured
// Ground truth is the construction parameter, not a hand label.
window.addEventListener('message', (event) => {
  const host = new URL(event.origin).hostname;
  if (host !== 'app.example.com') return;
  const { html } = event.data;
  document.body.innerHTML = html;
});
