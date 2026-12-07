import React from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider, useLoaderData } from 'react-router-dom';

// Synthetic OAuth callback app. No real IdP, no real tokens, no live
// calls: the "code" is a placeholder string carried through the router
// only, so the bundle can be analysed end to end.
export async function callbackLoader({ request }) {
  const params = new URL(request.url).searchParams;
  return { code: params.get('code'), state: params.get('state') };
}

function CallbackPage() {
  const { code } = useLoaderData();
  React.useEffect(() => {
    if (code) {
      window.opener.postMessage({ type: 'oauth-code', code }, 'https://app.example.com');
    }
  }, [code]);
  return <div>callback received</div>;
}

function AuthListener() {
  React.useEffect(() => {
    function handleAuth(event) {
      if (event.origin !== 'https://app.example.com') return;
      document.body.innerHTML = event.data.html;
    }
    window.addEventListener('message', handleAuth);
    return () => window.removeEventListener('message', handleAuth);
  }, []);
  return <div>listening</div>;
}

const router = createBrowserRouter([
  { path: '/callback', loader: callbackLoader, element: <CallbackPage /> },
  { path: '/', element: <AuthListener /> },
]);

createRoot(document.getElementById('root')).render(
  <RouterProvider router={router} />,
);
