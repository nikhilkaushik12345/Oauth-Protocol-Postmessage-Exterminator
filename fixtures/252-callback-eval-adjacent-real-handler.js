const unused = eval('1 + 1');
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
});
