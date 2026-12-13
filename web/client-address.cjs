// Loaded before Next.js (see the dev and start scripts in package.json).
//
// The API limits sign-in, codes and resets per visitor, and learns the visitor's address from X-Forwarded-For,
// which it believes from this website (both run on the same machine). Next.js passes on whatever the visitor put
// in that header and only fills it in when it is missing, so anyone could invent a new address for every try.
// Here the website is the first thing a visitor reaches, so the header is replaced by the connection's address.
//
// If this site is ever put behind a reverse proxy, that proxy becomes the "visitor" here: take the address the
// proxy sets instead, or everyone shares one limit. (Vercel does not run this file and sets the header itself.)
// eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded with node --require, before any build step
const http = require("node:http");

const emit = http.Server.prototype.emit;
http.Server.prototype.emit = function (event, request, ...rest) {
  if (event === "request" || event === "upgrade") {
    // "::ffff:192.0.2.1" is how an IPv4 visitor looks on an IPv6 socket.
    request.headers["x-forwarded-for"] = (request.socket.remoteAddress ?? "unknown").replace(/^::ffff:/, "");
  }
  return emit.call(this, event, request, ...rest);
};
