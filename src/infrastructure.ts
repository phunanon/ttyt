import express, { Response, Request, RequestHandler } from 'express';
import * as Crypto from './crypto';

export const app = express();
app.disable('x-powered-by');
export const sec = () => Math.floor(Date.now() / 1_000);

/** Signatures seen within the last 3 minutes, the longest any nonce is valid */
const seenSigs = new Map<string, number>();
const AlreadySeen = (sig: string) => {
  for (const [s, at] of seenSigs) {
    if (sec() - at <= 180) break;
    seenSigs.delete(s);
  }
  if (seenSigs.has(sig)) return true;
  seenSigs.set(sig, sec());
  return false;
};

export const VerifyNonceSig = async (
  req: Request,
  res: Response,
  pubkey?: string,
  verifyIsServerNonce = true,
) => {
  const publicKeyHeader = req.headers['x-ttyt-pubkey'];
  const nonceHeader = req.headers['x-ttyt-nonce'];
  const signatureHeader = req.headers['x-ttyt-nonce-sig'];
  if (!nonceHeader || !signatureHeader) {
    const err = 'X-TTYT-NONCE or X-TTYT-NONCE-SIG missing';
    res.status(402).type('text').end(err);
    return false;
  }
  if (!pubkey && !publicKeyHeader) {
    res.status(400).type('text').end('X-TTYT-PUBKEY missing');
    return false;
  }
  const nonce = `${nonceHeader}`;
  const signature = `${signatureHeader}`;
  if (verifyIsServerNonce && !Crypto.VerifyServerNonce(nonce)) {
    res.status(400).type('text').end('X-TTYT-NONCE invalid');
    return false;
  }
  // User nonces are `<epoch seconds>-<nonce>`, signed with the request line
  const skew = Math.abs(sec() - Number.parseInt(nonce));
  if (!verifyIsServerNonce && (Number.isNaN(skew) || skew > 60)) {
    const err = `X-TTYT-NONCE skew too large: ${skew} seconds`;
    res.status(401).type('text').end(err);
    return false;
  }
  const signed = verifyIsServerNonce
    ? nonce
    : `${req.method} ${req.originalUrl} ${nonce}`;
  const sigpubkey = pubkey ?? `${publicKeyHeader}`;
  const sigStatus = await Crypto.CheckEd25519Sig(sigpubkey, signed, signature);
  if (sigStatus.sig_error) {
    const err = `X-TTYT-NONCE-SIG error: ${sigStatus.sig_error}`;
    res.status(400).type('text').end(err);
    return false;
  }
  if (!sigStatus.sig_valid) {
    res.status(401).type('text').end('X-TTYT-NONCE-SIG invalid');
    return false;
  }
  if (AlreadySeen(signature)) {
    res.status(429).type('text').end('X-TTYT-NONCE-SIG already used');
    return false;
  }

  const numBits = Math.clz32(Number.parseInt(signature.slice(0, 8), 16));
  if (verifyIsServerNonce && numBits < Crypto.numBitsChallenge) {
    const body = `X-TTYT-NONCE-SIG ${numBits} < ${Crypto.numBitsChallenge} leading zero bits`;
    res.status(400).type('text').end(body);
    return false;
  }

  return true;
};

export const VerifyBodySig = async (
  req: Request,
  res: Response,
  pubkey: string,
) => {
  const signatureHeader = req.headers['x-ttyt-body-sig'];
  if (!signatureHeader) {
    res.status(400).type('text').end('X-TTYT-BODY-SIG missing');
    return false;
  }
  const signature = `${signatureHeader}`;
  const sigStatus = await Crypto.CheckEd25519Sig(pubkey, req.body, signature);
  if (sigStatus.sig_error) {
    const err = `X-TTYT-BODY-SIG error: ${sigStatus.sig_error}`;
    res.status(500).type('text').end(err);
    return false;
  }
  if (!sigStatus.sig_valid) {
    res.status(401).type('text').end('X-TTYT-BODY-SIG invalid');
    return false;
  }
  return signature;
};

const identityCache = new Set<string>();
setInterval(() => identityCache.clear(), 1_000);
export const RateLimited = (identity: string, res: Response) => {
  const limited = identityCache.has(identity);
  if (limited) {
    res.status(429).type('text').end('Identity rate limited');
    return true;
  }
  identityCache.add(identity);
  return false;
};

// Identities are 64 lowercase hex; aliases are hex prefixes of identities
const id = /^[0-9a-f]{64}$/;
const idOrAlias = /^[0-9a-f]{1,64}$/;
const paramRes = {
  identity: id,
  owner: id,
  from: id,
  to: idOrAlias,
  contact: idOrAlias,
};
for (const [name, re] of Object.entries(paramRes)) {
  app.param(name, (req, res, next, value: string) => {
    if (re.test(value)) next();
    else {
      const err = `[${name}] is not a valid identity or alias`;
      res.status(400).type('text').end(err);
    }
  });
}

const ContentSecurityPolicy = (): RequestHandler => {
  const csp = [
    "default-src 'self'",
    "style-src 'self' 'unsafe-inline'", // tmail's <style> is inline
    'worker-src blob:', // proof-of-work workers
    "frame-ancestors 'none'",
    "base-uri 'none'",
  ].join('; ');
  return (req, res, next) => {
    res.setHeader('Content-Security-Policy', csp);
    next();
  };
};

const csp = ContentSecurityPolicy();
app.use(csp);
app.use((req, res, next) => {
  if (req.method === 'POST' && !req.is('application/json')) {
    req.headers['content-type'] = 'application/json';
  }
  next();
});
app.use(express.text({ limit: '64kb' }));
app.use('/tmail', express.static('www'));

const PORT = process.env.PORT || 8000;

const server = app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});

process.on('SIGTERM', () => {
  server.close();
  process.exit(0);
});
