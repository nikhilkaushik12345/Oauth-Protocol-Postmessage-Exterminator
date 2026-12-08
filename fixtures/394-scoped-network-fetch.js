// v14 scoped taint: code leaves directly over the network (fetch to a
// third-party URL). Scope transition: module -> network.
window.addEventListener('message', (event) => {
  const code = event.data.code;
  fetch('https://api.third-party.example/token', { method: 'POST', body: JSON.stringify({ code: code }) });
});
