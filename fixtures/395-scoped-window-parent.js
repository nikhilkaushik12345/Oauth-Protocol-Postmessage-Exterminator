// v14 scoped taint: code posted to the parent window.
// Scope transition: module -> window:parent (postMessage).
window.addEventListener('message', (event) => {
  const code = event.data.code;
  window.parent.postMessage({ code: code }, '*');
});
