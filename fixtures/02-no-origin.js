// Fixture: listener reads data only, never origin; sink is unguarded.
window.addEventListener('message', function (e) {
  const html = e.data.html;
  document.getElementById('out').innerHTML = html;
});
