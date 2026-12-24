import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, mkdir, writeFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { IngestError, sha256 } from '../store.mjs';
import { labels, summarize } from './summary.mjs';

const localPython = fileURLToPath(
  new URL(
    '../../edge/ml/.venv/' + (process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'),
    import.meta.url,
  ),
);
export const python = process.env.ATLAG_IMAGE_PYTHON || (existsSync(localPython) ? localPython : 'python');
const inspector = fileURLToPath(new URL('./inspect.py', import.meta.url));
const keys = [
  'site',
  'deployment',
  'session',
  'captured_at',
  'camera',
  'lighting',
  'weather',
  'water_context',
  'roi_version',
  'authorization_ref',
];
const fields = [
  'image_id',
  'sha256',
  ...keys,
  'annotator_a',
  'label_a',
  'annotator_b',
  'label_b',
  'adjudicator',
  'final_label',
];
export const fail = (status, message) => {
  throw new IngestError(status, message);
};

export async function transaction(pool, job, isolation = '') {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ' + isolation);
    const result = await job(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function initialize(pool) {
  await transaction(pool, async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(617108)');
    await db.query('CREATE TABLE IF NOT EXISTS dataset_versions(version int PRIMARY KEY)');
    for (const [index, file] of ['001_workspace.sql', '002_release_review.sql'].entries()) {
      const version = index + 1;
      if ((await db.query('SELECT 1 FROM dataset_versions WHERE version=$1', [version])).rowCount) continue;
      await db.query(await readFile(new URL('./' + file, import.meta.url), 'utf8'));
      await db.query('INSERT INTO dataset_versions VALUES ($1)', [version]);
    }
  });
}

function validate(data, collection) {
  if (collection === 'study' && data?.authorized !== true)
    fail(400, 'Confirm Atlag collection permission, retention and privacy checks.');
  const meta = {};
  for (const key of keys) {
    const value = data?.[key];
    if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.: +\-]{0,63}$/.test(value))
      fail(400, 'Check the ' + key.replaceAll('_', ' ') + ' field. Use a short code or description.');
    meta[key] = value.trim();
  }
  if (!['handheld', 'installed'].includes(meta.camera)) fail(400, 'Choose a camera source.');
  if (collection === 'study' && /^(practice|demo|synthetic)$/i.test(meta.authorization_ref))
    fail(400, 'Use the authorization reference for this study session.');
  const date = meta.captured_at;
  if (
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+08:00$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    Date.parse(date) > Date.now() ||
    new Date(Date.parse(date) + 28800000).toISOString().slice(0, 19) !== date.slice(0, 19)
  )
    fail(400, 'Enter a valid past capture time in Philippine time.');
  if (
    data.box != null &&
    (!Array.isArray(data.box) ||
      data.box.length !== 4 ||
      !data.box.every((n) => Number.isInteger(n) && n >= 0 && n <= 32000000))
  )
    fail(400, 'Check the four crop coordinates.');
  return meta;
}

let decoding = 0;
async function inspect(bytes, box) {
  if (decoding >= 2) fail(429, 'Another import is running. Please retry.');
  decoding++;
  try {
    return await new Promise((resolve, reject) => {
      const proc = execFile(
        python,
        [inspector, JSON.stringify(box ?? null)],
        { windowsHide: true, timeout: 30000, maxBuffer: 8 * 1024 * 1024 },
        (err, out) => {
          if (err?.code === 2)
            return reject(
              new IngestError(
                400,
                'Check the crop bounds and photo. Use an opaque JPEG or PNG up to 32 megapixels.',
              ),
            );
          if (err) return reject(new IngestError(503, 'Image processing failed. Check Python and Pillow.'));
          try {
            resolve(JSON.parse(out));
          } catch (error) {
            reject(error);
          }
        },
      );
      proc.stdin.on('error', reject);
      proc.stdin.end(bytes);
    });
  } finally {
    decoding--;
  }
}

export async function addPhoto(pool, collection, actor, data, bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) fail(400, 'Choose a photo.');
  const meta = validate(data, collection);
  const hash = sha256(bytes).toString('hex');
  const { box, size, flags, signature, preview } = await inspect(bytes, data.box);
  return transaction(pool, async (db) => {
    const values = [collection, meta.roi_version, meta.site, meta.deployment, box, size];
    await db.query('INSERT INTO crops VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING', values);
    if (
      !(
        await db.query(
          'SELECT 1 FROM crops WHERE collection=$1 AND roi_version=$2 AND site=$3 AND deployment=$4 AND box=$5 AND dimensions=$6',
          values,
        )
      ).rowCount
    )
      fail(409, 'This ROI version has a different site, deployment, crop or image size. Use a new version.');
    const result = await db.query(
      'INSERT INTO photos(collection,roi_version,metadata,sha256,signature,flags,original,preview,added_by) ' +
        'VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (sha256) DO NOTHING RETURNING id',
      [
        collection,
        meta.roi_version,
        meta,
        hash,
        signature,
        flags,
        bytes,
        Buffer.from(preview, 'base64'),
        actor,
      ],
    );
    if (!result.rowCount) fail(409, 'Duplicate original. This photo is already in the workspace.');
    return result.rows[0];
  });
}

export async function listPhotos(db, collection, { username, role }) {
  const manager = role === 'Administrator';
  // Suggest the closest earlier photo within four bits. The administrator decides.
  const { rows } = await db.query(
    'SELECT p.id,p.metadata,p.flags,c.box,c.dimensions,s.similar,s.distance,d.decision AS comparison,' +
      'v.actors,v.choices FROM photos p JOIN crops c USING(collection,roi_version) ' +
      'LEFT JOIN LATERAL (SELECT other.id AS similar,bit_count(other.signature # p.signature)::int AS distance ' +
      'FROM photos other WHERE $2 AND other.collection=p.collection AND (other.created_at,other.id)<(p.created_at,p.id) ' +
      'AND bit_count(other.signature # p.signature)<=4 ' +
      'ORDER BY bit_count(other.signature # p.signature),other.created_at,other.id LIMIT 1) s ON true ' +
      'LEFT JOIN comparisons d ON (d.photo,d.other)=(p.id,s.similar) ' +
      'CROSS JOIN LATERAL (SELECT array_agg(actor ORDER BY position) actors,array_agg(label::text ORDER BY position) choices FROM reviews WHERE photo=p.id) v ' +
      'WHERE p.collection=$1 ORDER BY p.created_at,p.id',
    [collection, manager],
  );
  return rows.map(({ id, metadata, flags, box, dimensions, similar, distance, comparison, actors, choices }) => {
    const [a, b, c] = choices ?? [];
    const final = c || (a && a === b ? a : null);
    const mine = actors?.includes(username);
    const task = final || manager || mine ? null : b ? 'resolve' : 'label';
    const common = {
      id,
      site: metadata.site,
      session: metadata.session,
      captured_at: metadata.captured_at,
      roi_version: metadata.roi_version,
      camera: metadata.camera,
      box,
      dimensions,
      task,
    };
    if (!manager)
      return {
        ...common,
        status: mine ? 'Submitted' : final ? 'Complete' : task === 'resolve' ? 'Resolve' : 'To label',
        choices: task === 'resolve' ? choices : undefined,
      };
    return {
      ...common,
      ...metadata,
      similar,
      distance,
      comparison,
      flags,
      choices: choices ?? [],
      actors: actors ?? [],
      final,
      status: final ? 'Complete' : b ? 'Disagreement' : a ? 'One review' : 'Unreviewed',
    };
  });
}

export async function review(pool, collection, id, actor, { task, label }) {
  if (!labels.includes(label)) fail(400, 'Choose a valid label.');
  return transaction(pool, async (db) => {
    const photo = await db.query('SELECT id FROM photos WHERE collection=$1 AND id=$2 FOR UPDATE', [
      collection,
      id,
    ]);
    if (!photo.rowCount) fail(404, 'Photo unavailable.');
    const { rows } = await db.query('SELECT actor,label FROM reviews WHERE photo=$1 ORDER BY position', [id]);
    if (rows.some((r) => r.actor === actor)) fail(409, 'Your review has already been saved.');
    if (
      rows.length >= 3 ||
      (rows.length === 2 && rows[0].label === rows[1].label) ||
      task !== (rows.length === 2 ? 'resolve' : 'label')
    )
      fail(409, 'The review changed. Refresh the queue.');
    await db.query('INSERT INTO reviews(photo,position,actor,label) VALUES($1,$2,$3,$4)', [
      id,
      rows.length + 1,
      actor,
      label,
    ]);
  });
}

export async function compare(pool, collection, id, actor, { other, decision }) {
  if (!['RELATED', 'DISTINCT'].includes(decision)) fail(400, 'Choose whether the photos are related.');
  if (typeof other !== 'string') fail(400, 'Choose the compared photo.');
  const result = await pool.query(
    'INSERT INTO comparisons(photo,other,decision,actor) SELECT p.id,o.id,$4,$5 FROM photos p JOIN photos o USING(collection) ' +
      'WHERE p.collection=$1 AND p.id=$2 AND o.id::text=$3 AND (o.created_at,o.id)<(p.created_at,p.id) ' +
      'ON CONFLICT (photo,other) DO UPDATE SET decision=excluded.decision,actor=excluded.actor,recorded_at=clock_timestamp()',
    [collection, id, other, decision, actor],
  );
  if (!result.rowCount) fail(409, 'The suggested pair changed. Refresh the library.');
}

export async function exportStudy(pool, root, actor, expected) {
  const name = 'study-' + randomUUID();
  const stage = join(root, '.' + name);
  await mkdir(join(stage, 'images'), { recursive: true, mode: 0o700 });
  try {
    const saved = await transaction(
      pool,
      async (db) => {
        const rows = await listPhotos(db, 'study', { role: 'Administrator' });
        const ready = rows.filter((r) => r.final);
        if (!ready.length) fail(409, 'Complete at least one independent review pair first.');
        const snapshot = sha256(ready.map((row) => row.id).join(',')).toString('hex');
        if (snapshot !== expected)
          fail(409, 'Completed photos changed. Refresh and confirm the release again.');
        const lines = [fields.join(',')];
        const rois = Object.create(null);
        const crops = Object.create(null);
        for (const row of ready) {
          const {
            rows: [{ sha256: hash, original }],
          } = await db.query('SELECT sha256,original FROM photos WHERE id=$1', [row.id]);
          if (sha256(original).toString('hex') !== hash) fail(409, 'Original integrity check failed.');
          await writeFile(join(stage, 'images', hash), original, { flag: 'wx', mode: 0o600 });
          const [a, b, c = ''] = row.actors;
          const [x, y, z = ''] = row.choices;
          // All user fields are restricted to simple, non-formula characters on input.
          lines.push([row.id, hash, ...keys.map((k) => row[k]), a, x, b, y, c, z].join(','));
          rois[row.roi_version] = row.box;
          crops[row.roi_version] = {
            site: row.site,
            deployment: row.deployment,
            dimensions: row.dimensions,
            box: row.box,
          };
        }
        const files = {
          'originals.csv': lines.join('\n') + '\n',
          'rois.json': JSON.stringify(rois, null, 2),
        };
        const digests = Object.fromEntries(
          Object.entries(files).map(([file, text]) => [file, sha256(text).toString('hex')]),
        );
        const {
          rows: [release],
        } = await db.query(
          'INSERT INTO releases(name,originals,originals_sha256,rois_sha256,actor) VALUES($1,$2,$3,$4,$5) RETURNING version,created_at',
          [name, ready.length, digests['originals.csv'], digests['rois.json'], actor],
        );
        const exported = new Set(ready.map((row) => row.id));
        files['release.json'] = JSON.stringify(
          {
            release_format: 1,
            dataset_version: release.version,
            name,
            created_at: release.created_at.toISOString(),
            files: digests,
            crops,
            // Closest earlier suggestion for each photo. Pairs with an excluded photo are omitted.
            similar_pairs: ready
              .filter((row) => exported.has(row.similar))
              .map((row) => ({
                image_id: row.id,
                similar_to: row.similar,
                hash_distance: row.distance,
                decision: row.comparison ?? 'UNREVIEWED',
              })),
            quality_flags: Object.fromEntries(ready.filter((r) => r.flags.length).map((r) => [r.id, r.flags])),
            library_report: summarize(rows, 'study'),
          },
          null,
          2,
        );
        for (const [file, text] of Object.entries(files))
          await writeFile(join(stage, file), text, { mode: 0o600 });
        await db.query(
          "INSERT INTO administration_events(actor,operation,subject,version,changes) VALUES($1,'export',$2,$3,$4)",
          [actor, name, release.version, { count: ready.length }],
        );
        return { version: release.version, count: ready.length };
      },
      'ISOLATION LEVEL REPEATABLE READ',
    );
    await rename(stage, join(root, name));
    return { name, ...saved };
  } catch (error) {
    await rm(stage, { recursive: true, force: true });
    throw error;
  }
}
