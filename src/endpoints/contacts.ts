import { app, RateLimited, sec, VerifyNonceSig } from '../infrastructure';
import { all, get, run } from '../db';

const ResolveIdentities = (identity: string, contact: string) => {
  const owner = get<{ id: number }>(
    'SELECT id FROM Identity WHERE identity = ?',
    identity,
  );
  if (!owner) return 'owner identity not found';
  if (contact.length === 64) {
    return { ownerId: owner.id, identity: contact, alias: contact };
  }
  const entry = get<{ identity: string }>(
    'SELECT identity FROM Identity WHERE alias = ?',
    contact,
  );
  if (!entry) return 'contact alias not found';
  return { ownerId: owner.id, identity: entry.identity, alias: contact };
};

app.put('/ttyt/v1/contacts/:owner/:contact', async (req, res) => {
  const { owner, contact } = req.params;
  if (RateLimited(owner, res)) return;

  if (!(await VerifyNonceSig(req, res, owner, false))) return;

  const resolved = ResolveIdentities(owner, contact);
  if (typeof resolved === 'string') {
    res.status(404).type('text').end(resolved);
    return;
  }
  const { ownerId, identity, alias } = resolved;

  const insertContactSql =
    'INSERT OR IGNORE INTO Contact (addedSec, ownerId, identity, alias) VALUES (?, ?, ?, ?)';
  run(insertContactSql, sec(), ownerId, identity, alias);

  res.status(201).end();
});

app.get('/ttyt/v1/contacts/:owner', async (req, res) => {
  const { owner } = req.params;
  if (RateLimited(owner, res)) return;

  if (!(await VerifyNonceSig(req, res, owner, false))) return;

  const contacts = all(
    `SELECT c.identity, c.addedSec, c.alias FROM Contact c
     JOIN Identity o ON o.id = c.ownerId WHERE o.identity = ?`,
    owner,
  );

  res.json(contacts);
});

app.delete('/ttyt/v1/contacts/:owner/:contact', async (req, res) => {
  const { owner, contact } = req.params;
  if (RateLimited(owner, res)) return;

  if (!(await VerifyNonceSig(req, res, owner, false))) return;

  const resolved = ResolveIdentities(owner, contact);
  if (typeof resolved === 'string') {
    res.status(404).type('text').end(resolved);
    return;
  }
  const { ownerId, identity } = resolved;

  const deleteContactSql =
    'DELETE FROM Contact WHERE ownerId = ? AND identity = ?';
  run(deleteContactSql, ownerId, identity);

  res.status(204).end();
});
