// JSON.stringify(event.data) straight into an innerHTML sink.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const s = JSON.stringify(event.data);
  document.body.innerHTML = s;
});
