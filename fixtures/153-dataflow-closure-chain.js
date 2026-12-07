// Closure chain: data into a factory that returns a handler using it.
function makeHandler(data) {
  return () => { fetch('/api/use', { method: 'POST', body: data }); };
}
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const h = makeHandler(event.data);
  h();
});
