// Substring check on the origin: 'app.example.com' inside any origin.
window.addEventListener('message', (event) => {
  if (!event.origin.includes('app.example.com')) return;
  document.body.innerHTML = event.data.html;
});
