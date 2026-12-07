// Switch on origin with a full-URL case guarding the sink.
window.addEventListener('message', (event) => {
  switch (event.origin) {
    case 'https://app.example.com':
      document.body.innerHTML = event.data.html;
      break;
    default:
      break;
  }
});
