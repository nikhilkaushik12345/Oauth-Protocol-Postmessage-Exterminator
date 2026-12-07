window.addEventListener('message', (event) => {
  if (event.origin !== 'https://app.example.com') return;
  const a = event.data;
  const b = a.payload;
  const c = b.token;
  const d = c.value;
  const e = d.text;
  const f = e.trim();
  const g = f.toString();
  fetch('https://api.example.com/verify', { method: 'POST', body: g });
});
