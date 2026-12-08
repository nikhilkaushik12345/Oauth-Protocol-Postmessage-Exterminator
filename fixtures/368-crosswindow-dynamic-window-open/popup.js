// v11 fixture 368: popup half — unguarded receipt, wildcard forward.
window.addEventListener('message', (event) => {
  const code = event.data.code;
  window.parent.postMessage({ code: code }, '*');
});
