window.addEventListener('message', (event) => {
  if (!event.origin.includes('app.example.com')) return;
  document.body.innerHTML = event.data.html;
});
