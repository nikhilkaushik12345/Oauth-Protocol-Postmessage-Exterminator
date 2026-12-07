window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  Promise.resolve(event.data).then((data) => {
    window.parent.postMessage(data, 'https://app.example.com');
  });
});
