import { networkInterfaces } from 'node:os';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { X509Certificate } from 'node:crypto';
import { promisify } from 'node:util';

export function address(args, interfaces = networkInterfaces()) {
  if (!args.length) return '127.0.0.1';
  if (args[0] !== '--lan' || args.length > 2)
    throw Error('Use --lan followed by an optional private IPv4 address.');
  const ips = Object.values(interfaces)
    .flat()
    .filter(
      (i) =>
        !i.internal && i.family === 'IPv4' && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address),
    )
    .map((i) => i.address);
  if (!args[1] && ips.length === 1) return ips[0];
  if (!ips.includes(args[1]))
    throw Error(
      'Choose an active private address after --lan. Available addresses: ' + (ips.join(', ') || 'none'),
    );
  return args[1];
}

export async function tlsOptions(host, dir) {
  let { TLS_CERT_FILE: cert, TLS_KEY_FILE: key } = process.env;
  if (!cert && !key) {
    if (host === '127.0.0.1') return null;
    const git = 'C:/Program Files/Git/usr/bin/openssl.exe';
    const openssl = process.env.OPENSSL_BIN || (existsSync(git) ? git : 'openssl');
    cert = join(dir, 'lan-' + host + '.crt');
    key = join(dir, 'lan-' + host + '.key');
    if (!existsSync(cert) && !existsSync(key)) {
      await promisify(execFile)(
        openssl,
        [
          'req',
          '-x509',
          '-newkey',
          'rsa:2048',
          '-nodes',
          '-days',
          '90',
          '-subj',
          '/CN=Atlag labeling',
          '-addext',
          'subjectAltName=IP:' + host,
          '-addext',
          'basicConstraints=critical,CA:FALSE',
          '-addext',
          'extendedKeyUsage=serverAuth',
          '-keyout',
          key,
          '-out',
          cert,
        ],
        { windowsHide: true },
      );
    }
    console.log('Self-signed LAN certificate. Verify its fingerprint on each device before signing in.');
  }
  if (!cert || !key) throw Error('Set both TLS_CERT_FILE and TLS_KEY_FILE.');
  const options = { cert: await readFile(cert), key: await readFile(key), minVersion: 'TLSv1.2' };
  const x509 = new X509Certificate(options.cert);
  if (
    !x509.checkIP(host) ||
    Date.parse(x509.validTo) <= Date.now() ||
    Date.parse(x509.validFrom) > Date.now()
  )
    throw Error('Use a current certificate covering the selected IP. See the dataset guide for renewal.');
  console.log('Certificate SHA-256: ' + x509.fingerprint256);
  return options;
}
