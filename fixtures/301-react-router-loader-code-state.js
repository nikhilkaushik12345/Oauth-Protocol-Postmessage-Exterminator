// React Router loader: reads the OAuth callback params from request.url
// and returns them; the route component carries the code on via useLoaderData.
import { useLoaderData } from 'react-router-dom';
export async function loader({ request }) {
  const params = new URL(request.url).searchParams;
  const code = params.get('code');
  const state = params.get('state');
  return { code, state };
}
export function CallbackPage() {
  const { code } = useLoaderData();
  if (code) {
    window.opener.postMessage({ type: 'oauth-code', code }, 'https://app.example.com');
  }
  return null;
}
