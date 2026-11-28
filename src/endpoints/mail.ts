import { app, sec } from '../infrastructure';
import { RateLimited, VerifyBodySig, VerifyNonceSig } from '../infrastructure';
import { all, get, run } from '../db';

app.put('/ttyt/v1/mail/:from/:to', async (req, res) => {
  const { from, to } = req.params;
  if (RateLimited(from, res)) return;

  const bodySig = await VerifyBodySig(req, res, from);
  if (!bodySig) return;

  const column = to.length === 64 ? 'identity' : 'alias';
  const recipient = get<{ id: number }>(
    `SELECT id FROM Identity WHERE ${column} = ?`,
    to,
  );
  if (!recipient) {
    res.status(404).type('text').end('[recipient] not found');
    return;
  }

  const isContact = get(
    'SELECT 1 FROM Contact WHERE ownerId = ? AND identity = ?',
    recipient.id,
    from,
  );
  if (!isContact && !(await VerifyNonceSig(req, res))) return;

  const sender = get<{ alias: string }>(
    'SELECT alias FROM Identity WHERE identity = ?',
    from,
  );
  run(
    'INSERT INTO Mail (sentSec, body, bodySig, identity, alias, recipientId) VALUES (?, ?, ?, ?, ?, ?)',
    sec(),
    `${req.body}`,
    bodySig,
    from,
    sender?.alias ?? null,
    recipient.id,
  );

  res.status(200).type('text').end('Mail sent');
});

app.get('/ttyt/v1/mail/:identity/:start/:end', async (req, res) => {
  const gte = Number(req.params.start);
  const lte = Number(req.params.end);
  const { identity } = req.params;
  if (RateLimited(identity, res)) return;
  if (!Number.isInteger(gte) || !Number.isInteger(lte)) {
    res
      .status(400)
      .type('text')
      .end('[start epoch seconds] or [end epoch seconds] is not a number');
    return;
  }
  if (!(await VerifyNonceSig(req, res, identity, false))) return;
  const mail = all(
    `SELECT m.id, m.sentSec, m.body, m.bodySig, m.identity, m.alias FROM Mail m
     JOIN Identity r ON r.id = m.recipientId
     WHERE r.identity = ? AND m.sentSec BETWEEN ? AND ?
     ORDER BY m.sentSec DESC LIMIT 100`,
    identity,
    gte,
    lte,
  );
  res.json(mail);
});

app.get('/ttyt/v1/mail/:identity/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { identity } = req.params;
  if (RateLimited(identity, res)) return;
  if (!Number.isInteger(id)) {
    res.status(400).type('text').end('[id] is not a number');
    return;
  }
  if (!(await VerifyNonceSig(req, res, req.params.identity, false))) return;
  const mail = get(
    `SELECT m.sentSec, m.body, m.bodySig, m.identity, m.alias FROM Mail m
     JOIN Identity r ON r.id = m.recipientId WHERE m.id = ? AND r.identity = ?`,
    id,
    identity,
  );
  if (!mail) {
    res.status(404).type('text').end('Mail with that [id] not found');
    return;
  }
  res.json(mail);
});

app.delete('/ttyt/v1/mail/:identity/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { identity } = req.params;
  if (RateLimited(identity, res)) return;
  if (!Number.isInteger(id)) {
    res.status(400).type('text').end('[id] is not a number');
    return;
  }
  if (!(await VerifyNonceSig(req, res, identity, false))) return;

  const { changes } = run(
    `DELETE FROM Mail WHERE id = ?
     AND recipientId = (SELECT id FROM Identity WHERE identity = ?)`,
    id,
    identity,
  );

  res.status(changes ? 200 : 404).end();
});
