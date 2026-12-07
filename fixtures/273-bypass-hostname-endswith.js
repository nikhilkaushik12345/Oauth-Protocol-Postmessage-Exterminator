window.addEventListener('message', (event) => {
  if (!new URL(event.origin).hostname.endsWith('.app.example.com')) return;
  document.body.innerHTML = event.data.html;
});
