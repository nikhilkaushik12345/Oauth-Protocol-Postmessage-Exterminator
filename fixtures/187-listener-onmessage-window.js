// window.onmessage assignment, exact guard.
window.onmessage = (event) => {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
};
