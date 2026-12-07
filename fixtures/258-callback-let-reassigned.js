let handleMessage = (event) => { document.body.innerHTML = event.data.html; };
handleMessage = (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
};
window.addEventListener('message', handleMessage);
