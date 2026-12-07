// Promise.then continuation carries data to fetch.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  Promise.resolve(event.data).then((d) => {
    fetch('/api/use', { method: 'POST', body: d });
  });
});
