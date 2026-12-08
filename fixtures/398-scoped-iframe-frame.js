// v14 scoped taint: code posted into a child iframe.
// Scope transition: module -> iframe (postMessage to contentWindow).
window.addEventListener('message', (event) => {
  const code = event.data.code;
  const frame = document.getElementById('child');
  frame.contentWindow.postMessage({ code: code }, '*');
});
