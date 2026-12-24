import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import http from 'http';
import https from 'https';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';

import { afterAll, beforeAll, expect, it } from '@jest/globals';

import { follow, get, isPublicAddress, joinTxt } from '../src/domains/exposure/net';

let plain: http.Server;
let secure: https.Server;
let hits = 0;
const url = (server: http.Server | https.Server, path = '/', host = '127.0.0.1') =>
  `${server === secure ? 'https' : 'http'}://${host}:${(server.address() as AddressInfo).port}${path}`;
const listen = (server: http.Server | https.Server) => new Promise<void>((done) => server.listen(0, '127.0.0.1', done));

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'servx-cert-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '30', '-subj', '/CN=scan.test',
    '-keyout', join(dir, 'key'), '-out', join(dir, 'cert')], { stdio: 'ignore' });
  secure = https.createServer({ key: readFileSync(join(dir, 'key')), cert: readFileSync(join(dir, 'cert')) }, (_, res) => res.end('secure'));
  rmSync(dir, { recursive: true });
  plain = http.createServer((req, res) => {
    hits += 1;
    if (req.url === '/loop') return res.writeHead(302, { location: '/loop' }).end();
    if (req.url === '/away') return res.writeHead(301, { location: url(secure) }).end();
    if (req.url === '/dead') return res.writeHead(301, { location: 'http://127.0.0.1:1/' }).end();
    if (req.url === '/huge') return res.end(Buffer.alloc(5 * 1024 * 1024, 'x'));
    return res.end('hello');
  });
  await Promise.all([listen(plain), listen(secure)]);
});
afterAll(() => {
  plain.close();
  secure.close();
});

it('knows which addresses belong to the internet', () => {
  for (const ip of ['8.8.8.8', '172.32.0.1', '2606:4700::1111', '::ffff:8.8.8.8']) expect([ip, isPublicAddress(ip)]).toEqual([ip, true]);
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', 'fd00::1',
    'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1', 'localhost', '']) expect([ip, isPublicAddress(ip)]).toEqual([ip, false]);
});

it('never connects to its own machine or network', async () => {
  const before = hits;
  await expect(get(new URL(url(plain)))).rejects.toMatchObject({ code: 'ENOTPUBLIC' });
  // By name, and in the spellings that mean 127.0.0.1
  await expect(get(new URL(url(plain, '/', 'localhost')))).rejects.toMatchObject({ code: 'ENOTPUBLIC' });
  await expect(get(new URL(url(plain, '/', '2130706433')))).rejects.toMatchObject({ code: 'ENOTPUBLIC' });
  await expect(get(new URL(url(plain, '/', '[::ffff:127.0.0.1]')))).rejects.toMatchObject({ code: 'ENOTPUBLIC' });
  expect(hits).toBe(before);
});

it('reads a site whose certificate is not trusted, and says why', async () => {
  const { body, certificate } = await get(new URL(url(secure)), true);
  expect(body).toBe('secure');
  expect(certificate?.error).toBe('DEPTH_ZERO_SELF_SIGNED_CERT');
  expect(Math.round((certificate!.expires!.getTime() - Date.now()) / 86_400_000)).toBe(30);
});

it('follows redirects to an end', async () => {
  expect((await follow(url(plain, '/away'), true)).map((s) => s.body)).toEqual(['', 'secure']);
  expect((await follow(url(plain, '/dead'), true)).map((s) => s.status)).toEqual([301]);
  expect((await follow(url(plain, '/loop'), true)).length).toBe(6);
});

it('stops reading a page that is too big', async () => {
  const { body } = await get(new URL(url(plain, '/huge')), true);
  expect(body.length).toBeLessThan(1024 * 1024);
});

it('joins TXT records that arrive in parts', () => {
  expect(joinTxt('"v=spf1 include:a" " -all"')).toBe('v=spf1 include:a -all');
  expect(joinTxt('v=DMARC1; p=none')).toBe('v=DMARC1; p=none');
});
