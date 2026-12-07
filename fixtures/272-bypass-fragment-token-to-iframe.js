window.addEventListener('message', (event) => {
  const frame = document.getElementById('child');
  frame.contentWindow.postMessage(event.data, '*');
});
