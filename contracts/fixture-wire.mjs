import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import schema from './telemetry-v1.schema.json' with { type: 'json' };

const ajv = new Ajv({ allErrors: true });
addFormats(ajv);
const valid = ajv.compile(schema);
export const validTimestamp = ajv.compile(schema.properties.ts);
export const numberTokenLimit = 11;
export const payloadLimit = 512;

// Host-side fixture profile. The byte budget applies to the actual encoded body.
export function encodeObservation(observation) {
  if (!valid(observation)) throw new Error(ajv.errorsText(valid.errors));
  for (const [key, value] of Object.entries(observation)) {
    if (typeof value === 'number' && JSON.stringify(value).length > numberTokenLimit) {
      throw new Error(`${key} exceeds the fixture numeric token budget`);
    }
  }
  const body = JSON.stringify(observation);
  if (Buffer.byteLength(body) > payloadLimit) throw new Error('Telemetry exceeds 512 bytes');
  return body;
}

export { encodeObservation as encodeFixture };
