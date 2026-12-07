var handleMessage = function (event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
};
window.addEventListener('message', handleMessage);
