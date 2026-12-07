window.addEventListener('message', (event) => {
  window.opener.postMessage(event.data, '*');
});
