import('./missing.js').catch(() => import('./trust.js')).then((m) => {
  window.addEventListener('message', (event) => {
    if (event.origin !== 'https://app.example.com') return;
    document.body.innerHTML = event.data.html;
  });
});
