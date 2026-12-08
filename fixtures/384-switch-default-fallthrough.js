// v13: switch with a break-less default first — both sinks are unguarded:
// the default sink matches any origin, and the URL-case sink is reachable
// by falling through from default (an untrusted origin matches nothing,
// enters default, falls into the case).
window.addEventListener('message', (event) => {
  switch (event.origin) {
    default:
      document.body.innerHTML = event.data.html;
    case 'https://app.example.com':
      document.body.innerHTML = event.data.html;
      break;
  }
});
