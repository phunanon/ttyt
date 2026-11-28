import { app, prisma } from '../infrastructure';
import { RateLimited, VerifyBodySig, VerifyNonceSig } from '../infrastructure';

app.put('/ttyt/v1/mail/:from/:to', async (req, res) => {
  const { from, to } = req.params;
  if (RateLimited(from, res)) return;

  const bodySig = await VerifyBodySig(req, res, from);
  if (!bodySig) return;

  const where = to.length === 64 ? { identity: to } : { alias: to };
  const recipient = await prisma.identity.findUnique({ where });
  if (!recipient) {
    res.status(404).end('[recipient] not found');
    return;
  }

  const passesChallenge = await (async () => {
    const contact = await prisma.contact.findFirst({
      where: { ownerId: recipient.id, identity: from },
    });
    if (contact) return true;
    return await VerifyNonceSig(req, res);
  })();
  if (!passesChallenge) return;

  const body = `${req.body}`;
  const alias = await prisma.identity
    .findUnique({ where: { identity: from }, select: { alias: true } })
    .then(x => x?.alias);
  await prisma.mail.create({
    data: {
      sentSec: Math.floor(Date.now() / 1000),
      firstLine: getFirstLine(body),
      body,
      bodySig,
      identity: from,
      alias,
      recipient: { connect: { id: recipient.id } },
    },
  });

  res.status(200).end('Mail sent');
});

app.get('/ttyt/v1/mail/:identity/:start/:end', async (req, res) => {
  const gte = Number(req.params.start);
  const lte = Number(req.params.end);
  const { identity } = req.params;
  if (RateLimited(identity, res)) return;
  if (!Number.isInteger(gte) || !Number.isInteger(lte)) {
    res
      .status(400)
      .end('[start epoch seconds] or [end epoch seconds] is not a number');
    return;
  }
  if (!(await VerifyNonceSig(req, res, identity, false))) return;
  const mail = await prisma.mail.findMany({
    select: {
      id: true,
      sentSec: true,
      body: true,
      bodySig: true,
      firstLine: true,
      identity: true,
      alias: true,
    },
    where: { recipient: { identity }, sentSec: { gte, lte } },
    orderBy: { sentSec: 'desc' },
    take: 100,
  });
  res.json(mail);
});

app.get('/ttyt/v1/mail/:identity/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { identity } = req.params;
  if (RateLimited(identity, res)) return;
  if (!Number.isInteger(id)) {
    res.status(400).end('[id] is not a number');
    return;
  }
  if (!(await VerifyNonceSig(req, res, req.params.identity, false))) return;
  const mail = await prisma.mail.findFirst({
    select: {
      sentSec: true,
      body: true,
      bodySig: true,
      identity: true,
      alias: true,
    },
    where: { id, recipient: { identity } },
  });
  if (!mail) {
    res.status(404).end('Mail with that [id] not found');
    return;
  }
  res.json(mail);
});

app.delete('/ttyt/v1/mail/:identity/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { identity } = req.params;
  if (RateLimited(identity, res)) return;
  if (!Number.isInteger(id)) {
    res.status(400).end('[id] is not a number');
    return;
  }
  if (!(await VerifyNonceSig(req, res, identity, false))) return;

  const { count } = await prisma.mail.deleteMany({
    where: { id, recipient: { identity } },
  });

  res.status(count ? 200 : 404).end();
});

function getFirstLine(str: string) {
  const max = 256;
  for (let i = 0; i < str.length && i < max; i++) {
    const c = str[i];
    if (c === '\n') return str.slice(0, i);
    if (c === '\r' && str[i + 1] === '\n') return str.slice(0, i);
  }
  return str.slice(0, max);
}
