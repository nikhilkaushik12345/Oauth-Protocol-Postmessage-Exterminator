window.addEventListener('message', (event) => {
  if (!/^https:\/\/app\.example\.com$|^https:\/\/partner\.example\.com$/.test(event.origin)) return;
  document.body.innerHTML = event.data.html;
});
