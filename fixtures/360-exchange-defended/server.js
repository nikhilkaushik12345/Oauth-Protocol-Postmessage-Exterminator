// v10 fixture 360: server half — session cookie, all three flags.
function handleToken(req, res) {
  res.writeHead(200, { 'Set-Cookie': 'session=SYNTHETIC_SESSION; HttpOnly; Secure; SameSite=Lax; Path=/' });
  res.end('{}');
}
module.exports = { handleToken };
