// v13: break'd default before the URL case — default cannot fall through
// into the case, so the case sink is reachable only by a trusted-origin
// match: guarded. (Contrast 384, where the break-less default poisons it.)
window.addEventListener('message', (event) => {
  switch (event.origin) {
    default:
      break;
    case 'https://app.example.com':
      document.body.innerHTML = event.data.html;
      break;
  }
});
