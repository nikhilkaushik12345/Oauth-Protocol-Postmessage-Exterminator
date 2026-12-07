export default function Page({ searchParams }) {
  const code = searchParams.code;
  if (code) {
    window.opener.postMessage({ type: 'oauth-code', code }, 'https://app.example.com');
  }
  return null;
}
