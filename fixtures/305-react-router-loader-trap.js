// TRAP: the loader returns the code and the component posts it to the
// opener with a WILDCARD targetOrigin — the framework route hides nothing,
// the wildcard send is still the finding.
import { useLoaderData } from 'react-router-dom';
export async function loader({ request }) {
  const params = new URL(request.url).searchParams;
  const code = params.get('code');
  return { code };
}
export function CallbackPage() {
  const { code } = useLoaderData();
  if (code) {
    window.opener.postMessage({ type: 'oauth-code', code }, '*');
  }
  return null;
}
