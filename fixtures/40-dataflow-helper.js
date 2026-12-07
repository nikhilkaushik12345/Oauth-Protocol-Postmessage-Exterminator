function processData(data) {
  fetch('/ingest', { method: 'POST', body: JSON.stringify(data) });
}
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  processData(event.data);
});
