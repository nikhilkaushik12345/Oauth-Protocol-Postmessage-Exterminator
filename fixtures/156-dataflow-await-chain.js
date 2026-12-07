// Async/await chain: data -> fetch -> json -> innerHTML.
window.addEventListener('message', async (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const p = await fetch('/api/validate', { method: 'POST', body: event.data });
  const j = await p.json();
  document.body.innerHTML = j.html;
});
