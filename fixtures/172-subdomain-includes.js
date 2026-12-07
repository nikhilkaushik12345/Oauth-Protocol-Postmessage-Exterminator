// includes('app.example.com') on the origin — HOSTNAME_ONLY.
window.addEventListener('message', (event) => {
  if (!event.origin.includes('app.example.com')) return;
  document.body.innerHTML = event.data.html;
});
