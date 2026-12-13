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

// Second job: Next.js sends /api/* to the API through agents capped at 256 connections. Every open live page holds
// one, so the 257th request (a sign-in, anything) waited until somebody closed a page. Lift that cap.
// (e2e/fixes.spec.ts opens 300 live streams; check both after a Next.js upgrade.)
const addRequest = http.Agent.prototype.addRequest;
http.Agent.prototype.addRequest = function (...args) {
  if (this.maxSockets === 256) {
    this.maxSockets = Infinity;
    // Close an idle connection before the API does (uvicorn --timeout-keep-alive 65). When both gave up at the
    // same moment, a request sent on the closing connection failed with a 500.
    this.options.timeout = 30_000;
  }
  return addRequest.apply(this, args);
};
