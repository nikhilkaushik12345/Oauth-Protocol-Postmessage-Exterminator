// try/catch: data in try, error message in catch.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  try {
    fetch('/api/use', { method: 'POST', body: event.data });
  } catch (err) {
    document.body.innerHTML = err.message;
  }
});
