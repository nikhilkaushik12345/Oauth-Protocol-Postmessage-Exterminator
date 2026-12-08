// v14 scoped taint: code passed to a local helper that posts it wildcard.
// Scope transition: module -> function:forward (call-arg), then
// function:forward -> popup (postMessage to window.opener).
window.addEventListener('message', (event) => {
  const code = event.data.code;
  forward(code);
});
function forward(code) {
  window.opener.postMessage({ code: code }, '*');
}
