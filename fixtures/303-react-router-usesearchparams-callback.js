// React Router callback route: useSearchParams() reads the code, and the
// success branch posts it to the opener.
import { useSearchParams } from 'react-router-dom';
export function CallbackPage() {
  const [searchParams] = useSearchParams();
  const code = searchParams.get('code');
  const error = searchParams.get('error');
  if (error) {
    window.opener.postMessage({ type: 'oauth-error', error }, 'https://app.example.com');
  } else if (code) {
    window.opener.postMessage({ type: 'oauth-code', code }, 'https://app.example.com');
  }
  return null;
}
