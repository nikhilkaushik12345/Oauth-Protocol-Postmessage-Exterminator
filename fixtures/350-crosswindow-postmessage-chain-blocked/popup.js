// v10 fixture 350: popup half — exact origin check, addressed send.
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  const code = event.data.code;
  window.parent.postMessage({ code: code }, window.location.origin);
});
