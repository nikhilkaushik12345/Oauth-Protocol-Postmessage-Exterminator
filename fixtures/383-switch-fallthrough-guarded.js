// v13: switch fall-through between two full-URL cases — the sink in the
// second case is reachable only via a trusted-origin match (directly, or by
// falling through from the first trusted case): guarded.
window.addEventListener('message', (event) => {
  switch (event.origin) {
    case 'https://app.example.com':
    case 'https://partner.example.com':
      document.body.innerHTML = event.data.html;
      break;
    default:
      break;
  }
});
