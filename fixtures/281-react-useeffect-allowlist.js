import { useEffect } from 'react';
const ALLOWED = ['https://app.example.com'];
function Auth() {
  useEffect(() => {
    const handler = (event) => {
      if (!ALLOWED.includes(event.origin)) return;
      document.body.innerHTML = event.data.html;
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);
}
