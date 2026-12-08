// v11 fixture 370: popup half — unguarded receipt, wildcard forward.
// No edge reaches it (the opener's URL is a parameter), so the chain
// is not stitched.
window.addEventListener('message', (event) => {
  const code = event.data.code;
  window.parent.postMessage({ code: code }, '*');
});
