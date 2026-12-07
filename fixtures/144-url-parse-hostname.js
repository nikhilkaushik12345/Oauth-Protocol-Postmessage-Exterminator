// new URL(event.origin).hostname compared — hostname-only, not full origin.
window.addEventListener('message', (event) => {
  const u = new URL(event.origin);
  if (u.hostname !== 'app.example.com') return;
  document.body.innerHTML = event.data.html;
});
