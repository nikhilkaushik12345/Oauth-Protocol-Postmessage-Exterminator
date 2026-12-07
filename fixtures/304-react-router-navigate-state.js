// React Router: the code travels in navigate() state, not in the URL.
// The analyser records the navigate-with-state call and its keys.
import { useSearchParams, useNavigate } from 'react-router-dom';
export function StartPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  if (code) {
    navigate('/done', { state: { code, state } });
  }
  return null;
}
