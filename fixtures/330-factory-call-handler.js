// v8 left-open, resolved: the handler comes from a factory call —
// makeHandler() returns exactly one function, which is the handler.
function makeHandler() {
  return (event) => {
    if (event.origin !== 'https://app.example.com') return;
    document.body.innerHTML = event.data.html;
  };
}
window.addEventListener('message', makeHandler());
