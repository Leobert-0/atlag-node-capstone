import express from 'express';
import { operatorAuth, authorize, provisionAccount } from '../operator-auth.mjs';
import { IngestError } from '../store.mjs';
import { addPhoto, listPhotos, review, compare, exportStudy, fail, transaction } from './store.mjs';
import { summarize } from './summary.mjs';

export function datasetApp(pool, exportsRoot) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
    });
    if (req.get('host') !== req.socket.localAddress + ':' + req.socket.localPort) return res.sendStatus(403);
    next();
  });
  const api = express.Router();
  const admin = authorize('Administrator');
  api.use(operatorAuth(pool, { dataset: true }), express.json({ limit: '4kb' }));
  api.use((req, res, next) => {
    if (req.method !== 'GET' && req.get('X-Reviewer') !== req.operator.username)
      fail(409, 'Account changed. Reload before continuing.');
    next();
  });
  api.get('/reviewers', admin, async (req, res) => {
    res.json(
      (
        await pool.query(
          "SELECT username,enabled FROM operator_accounts WHERE role='Reviewer' ORDER BY username",
        )
      ).rows,
    );
  });
  api.post('/reviewers', admin, async (req, res) => {
    const { username, password } = req.body ?? {};
    try {
      await provisionAccount(pool, username, 'Reviewer', password, ['Reviewer']);
    } catch (e) {
      if (e.code === '23505') fail(409, 'Account ID already exists.');
      if (!e.code) fail(400, 'Use a lowercase reviewer ID and a password of at least 12 characters.');
      throw e;
    }
    res.sendStatus(201);
  });
  api.post('/reviewers/:username', admin, async (req, res) => {
    if (typeof req.body?.enabled !== 'boolean') fail(400, 'Choose an access state.');
    const result = await pool.query(
      "UPDATE operator_accounts SET enabled=$1 WHERE username=$2 AND role='Reviewer' RETURNING username",
      [req.body.enabled, req.params.username],
    );
    if (!result.rowCount) fail(404, 'Reviewer unavailable.');
    res.sendStatus(204);
  });
  api.post('/export', admin, async (req, res) => {
    if (req.body?.confirmed !== true) fail(400, 'Confirm the release checks.');
    res.json(await exportStudy(pool, exportsRoot, req.operator.username, req.body.snapshot));
  });
  api.param('collection', (req, res, next, value) => {
    if (!['practice', 'study'].includes(value)) fail(404, 'Unknown collection.');
    next();
  });
  api.param('id', (req, res, next, value) => {
    if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)) fail(404, 'Unknown photo.');
    next();
  });
  api.get('/:collection/photos', async (req, res) => {
    res.json(await listPhotos(pool, req.params.collection, req.operator));
  });
  api.get('/:collection/report', admin, async (req, res) => {
    const { collection } = req.params;
    res.json(summarize(await listPhotos(pool, collection, req.operator), collection));
  });
  api.post(
    '/:collection/photos',
    admin,
    express.raw({ type: 'application/octet-stream', limit: '16mb', inflate: false }),
    async (req, res) => {
      let data;
      try {
        data = JSON.parse(decodeURIComponent(req.get('X-Capture')));
      } catch {
        fail(400, 'Missing capture details.');
      }
      res
        .status(201)
        .json(await addPhoto(pool, req.params.collection, req.operator.username, data, req.body));
    },
  );
  api.get('/:collection/photos/:id', async (req, res) => {
    const result = await pool.query('SELECT preview FROM photos WHERE collection=$1 AND id=$2', [
      req.params.collection,
      req.params.id,
    ]);
    if (!result.rowCount) fail(404, 'Photo unavailable.');
    res.type('image/jpeg').send(result.rows[0].preview);
  });
  api.delete('/:collection/photos/:id', admin, async (req, res) => {
    await transaction(pool, async (db) => {
      const result = await db.query('DELETE FROM photos WHERE collection=$1 AND id=$2', [
        req.params.collection,
        req.params.id,
      ]);
      if (!result.rowCount) fail(404, 'Photo unavailable.');
      await db.query(
        "INSERT INTO administration_events(actor,operation,subject,version,changes) VALUES($1,'delete',$2,1,'{}')",
        [req.operator.username, req.params.id],
      );
    });
    res.sendStatus(204);
  });
  api.post('/:collection/photos/:id/reviews', authorize('Reviewer'), async (req, res) => {
    await review(pool, req.params.collection, req.params.id, req.operator.username, req.body ?? {});
    res.sendStatus(204);
  });
  api.post('/:collection/photos/:id/comparison', admin, async (req, res) => {
    await compare(pool, req.params.collection, req.params.id, req.operator.username, req.body ?? {});
    res.sendStatus(204);
  });
  app.use('/v1/operator', api);
  app.use((err, req, res, next) => {
    if (err instanceof IngestError) return res.status(err.status).json({ error: err.message });
    if (err.status === 413) return res.status(413).json({ error: 'Use a photo up to 16 MiB.' });
    if ([400, 415].includes(err.status))
      return res.status(err.status).json({ error: 'Check the submitted data.' });
    res.status(503).json({ error: 'Workspace unavailable. Refresh before retrying.' });
  });
  return app;
}
