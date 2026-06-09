/**
 * Read Chrome (or Edge / Brave / Chromium) cookies from the local profile
 * SQLite store, decrypt them using the OS keychain, and expose the auth
 * material we need to talk to Google services as the signed-in browser user.
 *
 * macOS only for now. Windows + Linux land later (DPAPI / libsecret).
 *
 * Privacy:
 * - Cookies stay on this machine. They are only used to authenticate
 *   outbound requests to the same domains the browser is already logged into.
 * - We copy the Cookies SQLite file to a tmp path before reading so a running
 *   Chrome doesn't fight us for the file lock.
 */

import { execFileSync } from 'node:child_process';
import { createDecipheriv, pbkdf2Sync, createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, platform, tmpdir } from 'node:os';
import { join } from 'node:path';

import Database from 'better-sqlite3';

const CHROME_PROFILES_MAC = [
  'Google/Chrome/Default',
  'Google/Chrome/Profile 1',
  'Google/Chrome/Profile 2',
  'Google/Chrome/Profile 3',
  'Microsoft Edge/Default',
  'Microsoft Edge/Profile 1',
  'BraveSoftware/Brave-Browser/Default',
  'Chromium/Default',
];

/** Cookies pulled out of the store. */
type CookieMap = Record<string, string>;

export interface BrowserAuth {
  /** Cookie header value, ready to put on outbound requests. */
  cookieHeader: string;
  /** SAPISID value, needed to compute the SAPISIDHASH Authorization header. */
  sapisid: string;
  /** The profile path we read from, for debugging. */
  source: string;
}

/** Find the first existing Chrome-family Cookies file. macOS only for now. */
function findCookiesFile(): { path: string; service: string } | null {
  if (platform() !== 'darwin') return null;
  const base = join(homedir(), 'Library/Application Support');
  for (const p of CHROME_PROFILES_MAC) {
    const file = join(base, p, 'Cookies');
    if (existsSync(file)) {
      const service =
        p.startsWith('Microsoft Edge') ? 'Microsoft Edge Safe Storage'
        : p.startsWith('BraveSoftware') ? 'Brave Safe Storage'
        : p.startsWith('Chromium') ? 'Chromium Safe Storage'
        : 'Chrome Safe Storage';
      return { path: file, service };
    }
  }
  return null;
}

/** Read the AES key from the macOS keychain. Throws if not found. */
function macKeychainPassword(service: string): string {
  return execFileSync('security', ['find-generic-password', '-s', service, '-w'], {
    encoding: 'utf8',
  }).trim();
}

/** Decrypt a single Chrome cookie value. Returns '' if unrecognized. */
function decryptValue(encrypted: Buffer, key: Buffer): string {
  if (!encrypted || encrypted.length < 3) return '';
  const version = encrypted.slice(0, 3).toString();
  if (version !== 'v10' && version !== 'v11') return '';
  const iv = Buffer.alloc(16, 0x20);
  const d = createDecipheriv('aes-128-cbc', key, iv);
  let out = Buffer.concat([d.update(encrypted.slice(3)), d.final()]);
  // Chrome on macOS prepends a 32-byte SHA256 of host_key for integrity.
  out = out.slice(32);
  return out.toString('utf8');
}

/**
 * Pull the Google auth cookies (SAPISID + companions) for *.google.com /
 * issues.chromium.org from the local browser store.
 *
 * Returns null if no browser profile is found or the user isn't signed in.
 */
let _cache: { auth: BrowserAuth | null; at: number } | null = null;
const CACHE_MS = 60 * 1000;

export function getBrowserAuth(): BrowserAuth | null {
  if (_cache && Date.now() - _cache.at < CACHE_MS) return _cache.auth;
  const found = findCookiesFile();
  if (!found) { _cache = { auth: null, at: Date.now() }; return null; }
  let auth: BrowserAuth | null = null;
  let tmpDir: string | null = null;
  try {
    tmpDir = mkdtempSync(join(tmpdir(), 'crbuddy-ck-'));
    const tmpFile = join(tmpDir, 'Cookies');
    copyFileSync(found.path, tmpFile);
    const pwd = macKeychainPassword(found.service);
    const key = deriveKey(pwd);
    const db = new Database(tmpFile, { readonly: true });
    const rows = db.prepare(`
      SELECT name, encrypted_value FROM cookies
      WHERE host_key IN ('.google.com', '.chromium.org', '.issues.chromium.org', '.issuetracker.google.com')
        AND name IN (
          'SAPISID', 'SID', 'HSID', 'SSID', 'APISID',
          '__Secure-1PAPISID', '__Secure-3PAPISID',
          '__Secure-1PSID', '__Secure-3PSID',
          '__Secure-1PSIDCC', '__Secure-3PSIDCC'
        )
    `).all() as Array<{ name: string; encrypted_value: Buffer }>;
    db.close();
    const cookies: CookieMap = {};
    for (const r of rows) {
      const v = decryptValue(r.encrypted_value, key);
      if (v) cookies[r.name] = v;
    }
    if (!cookies.SAPISID) {
      auth = null;
    } else {
      auth = {
        cookieHeader: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; '),
        sapisid: cookies.SAPISID,
        source: found.path,
      };
    }
  } catch {
    auth = null;
  } finally {
    if (tmpDir) {
      try { rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  }
  _cache = { auth, at: Date.now() };
  return auth;
}

function deriveKey(password: string): Buffer {
  return pbkdf2Sync(password, 'saltysalt', 1003, 16, 'sha1');
}

/**
 * Build the Authorization header value Google's web frontends expect when
 * authenticating with SAPISID cookies.
 *
 * Format: `SAPISIDHASH <unix-ts>_<sha1(ts + " " + SAPISID + " " + origin)>`
 */
export function sapisidHashHeader(sapisid: string, origin: string): string {
  const ts = Math.floor(Date.now() / 1000);
  const h = createHash('sha1').update(`${ts} ${sapisid} ${origin}`).digest('hex');
  return `SAPISIDHASH ${ts}_${h}`;
}
