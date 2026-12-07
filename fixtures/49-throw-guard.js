// Fixture: throw guard on wrong origin.
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') throw new Error('untrusted origin');
  window.parent.postMessage(event.data, 'https://app.example.com');
});
