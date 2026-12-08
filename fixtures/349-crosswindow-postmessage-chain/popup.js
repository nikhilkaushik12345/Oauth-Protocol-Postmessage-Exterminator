// v10 fixture 349: popup half — unguarded receipt, wildcard forward.
window.addEventListener('message', (event) => {
  const code = event.data.code;
  window.parent.postMessage({ code: code }, '*');
});
