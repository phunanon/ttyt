import { app, RateLimited, sec, VerifyNonceSig } from '../infrastructure';
import { get, run } from '../db';

app.put('/ttyt/v1/identity/:identity', async (req, res) => {
  const { identity } = req.params;
  if (RateLimited(identity, res)) return;

  if (!(await VerifyNonceSig(req, res, identity))) return;

  if (get('SELECT 1 FROM Identity WHERE identity = ?', identity)) {
    res.status(200).end();
    return;
  }

  let alias = identity.slice(0, 1);
  for (let i = 0; i < identity.length; ++i) {
    if (get('SELECT 1 FROM Identity WHERE alias = ?', alias)) {
      alias = identity.slice(0, i + 1);
    } else {
      break;
    }
  }

  const { lastInsertRowid: ownerId } = run(
    'INSERT INTO Identity (createdSec, identity, alias) VALUES (?, ?, ?)',
    sec(),
    identity,
    alias,
  );
  run(
    'INSERT INTO Contact (addedSec, ownerId, identity, alias) VALUES (?, ?, ?, ?)',
    sec(),
    ownerId,
    identity,
    alias,
  );

  res.status(201).type('text').end(alias);
});
