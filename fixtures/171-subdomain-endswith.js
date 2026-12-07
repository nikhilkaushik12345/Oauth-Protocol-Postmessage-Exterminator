// endsWith('.app.example.com') — hostname/substring check, HOSTNAME_ONLY.
window.addEventListener('message', (event) => {
  if (!event.origin.endsWith('.app.example.com')) return;
  document.body.innerHTML = event.data.html;
});
