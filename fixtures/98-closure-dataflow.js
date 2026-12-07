// Data captured in a closure, used later in a setTimeout callback.
let captured = null;
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  captured = event.data;
  setTimeout(() => { fetch('/api/apply', { method: 'POST', body: JSON.stringify(captured) }); }, 0);
});
