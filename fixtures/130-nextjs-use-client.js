// Next.js 'use client' component with useEffect registration.
'use client';
function useEffect(fn, deps) { fn(); }
useEffect(() => {
  window.addEventListener('message', (event) => {
    if (event.origin !== 'https://app.example.com') return;
    document.body.innerHTML = event.data.html;
  });
}, []);
