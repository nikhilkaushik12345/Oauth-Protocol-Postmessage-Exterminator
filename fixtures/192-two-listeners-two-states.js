// Two listeners: one exact, one regex.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
window.addEventListener('message', (event) => {
  if (!/^https:\/\/app\.example\.com$/.test(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
