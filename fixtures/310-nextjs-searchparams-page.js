// Next.js page: the callback params arrive as searchParams props.
export default function Page({ searchParams }) {
  const code = searchParams.code;
  const error = searchParams.error;
  if (error) {
    window.opener.postMessage({ type: 'oauth-error', error }, 'https://app.example.com');
  } else if (code) {
    window.opener.postMessage({ type: 'oauth-code', code }, 'https://app.example.com');
  }
  return null;
}
