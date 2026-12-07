document.getElementById('send').addEventListener('click', async () => {
  await import('./sender.js');
  window.parent.postMessage('hello', 'https://app.example.com');
});
