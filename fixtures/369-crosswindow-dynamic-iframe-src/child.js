// v11 fixture 369: child half — unguarded receipt, wildcard forward.
window.addEventListener('message', (event) => {
  const code = event.data.code;
  window.parent.postMessage({ code: code }, '*');
});
