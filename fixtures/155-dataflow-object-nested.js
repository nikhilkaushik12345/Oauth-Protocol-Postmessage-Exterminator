// Object-property carrier: nested token reaches fetch.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const out = {};
  out.nested = { token: event.data.token };
  fetch('/api/use', { method: 'POST', body: out.nested.token });
});
