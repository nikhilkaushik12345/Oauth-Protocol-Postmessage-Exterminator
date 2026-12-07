// Next.js 'use client' callback page: reads the code via useSearchParams
// and registers the popup listener in useEffect (with cleanup).
'use client';
import { useSearchParams } from 'next/navigation';
function useEffect(fn, deps) { fn(); }
function handleAuth(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
export default function CallbackPage() {
  const [searchParams] = useSearchParams();
  const code = searchParams.get('code');
  useEffect(() => {
    window.addEventListener('message', handleAuth);
    return () => window.removeEventListener('message', handleAuth);
  }, []);
  return code;
}
