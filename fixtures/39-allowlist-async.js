const TRUSTED = ['https://app.example.com'];
window.addEventListener('message', async (event) => {
  if (!TRUSTED.includes(event.origin)) return;
  await fetch('/ingest');
});
