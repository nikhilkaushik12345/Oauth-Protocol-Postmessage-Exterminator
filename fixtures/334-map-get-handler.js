// v8 left-open, resolved: the handler lives in a Map table and is
// fetched with a literal key.
const handlers = new Map([['message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}]]);
window.addEventListener('message', handlers.get('message'));
