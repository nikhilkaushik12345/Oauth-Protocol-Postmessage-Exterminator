// v14 scoped taint: this page IS the popup — it forwards the code to
// its opener. Scope transition: module -> popup (postMessage to
// window.opener).
window.addEventListener('message', (event) => {
  const code = event.data.code;
  window.opener.postMessage({ code: code }, '*');
});
