// Sounding share codes: the website's "Send to the game" (js/pages/soundingPanel.js) keeps a High Risk sounding file
// (js/forecast/soundingExport.js soundingFile) under a short code, and the Sounding Lab (roblox/Labs/SoundingLab)
// redeems it through the game feed. Codes live in memory only and expire after TTL_MS, so they cost nothing to keep:
// a restart forgets them, which is fine for something meant to be typed in within minutes.
//
//   code      6 characters from an alphabet without look-alikes (no 0/O, 1/I/L), e.g. "K7QX4M"
//   uses      any number of times until it expires (a friend can type the same code)
//   limits    at most MAX_CODES held (the oldest goes first), MAX_BYTES a file, PER_IP_LIMIT new codes a sender
//             per PER_IP_WINDOW_MS

export const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
export const TTL_MS = 30 * 60 * 1000;
export const MAX_CODES = 500;
export const MAX_BYTES = 48 * 1024;
export const PER_IP_LIMIT = 12;
export const PER_IP_WINDOW_MS = 10 * 60 * 1000;
const MIN_LEVELS = 8, MAX_LEVELS = 400;

const finite = v => typeof v === 'number' && Number.isFinite(v);

// A code as typed: upper case, spaces and dashes dropped. null when it can't be one.
export function normalizeCode(text) {
  const code = String(text ?? '').toUpperCase().replace(/[\s-]/g, '');
  return code.length === CODE_LENGTH && [...code].every(c => ALPHABET.includes(c)) ? code : null;
}

// The file kept: only a High Risk sounding file with enough usable levels. Returns { file } or { error }.
export function checkSoundingFile(file) {
  if (!file || typeof file !== 'object' || file.format !== 'high-risk-sounding') return { error: 'Not a High Risk sounding file' };
  if (file.version !== 1) return { error: 'Unknown sounding file version' };
  const levels = Array.isArray(file.levels) ? file.levels.filter(l => l && finite(l.p) && finite(l.t)) : [];
  if (levels.length < MIN_LEVELS || levels.length > MAX_LEVELS) return { error: `A sounding needs ${MIN_LEVELS} to ${MAX_LEVELS} levels` };
  const text = JSON.stringify(file);
  if (Buffer.byteLength(text) > MAX_BYTES) return { error: 'Sounding file too large' };
  return { file, text };
}

export class ShareCodes {
  constructor({ now = () => Date.now(), random = Math.random } = {}) {
    this.now = now;
    this.random = random;
    this.codes = new Map(); // code -> { text, expires, title }
    this.senders = new Map(); // ip -> [times]
  }

  prune() {
    const t = this.now();
    for (const [code, entry] of this.codes) if (entry.expires <= t) this.codes.delete(code);
    for (const [ip, times] of this.senders) {
      const kept = times.filter(x => x > t - PER_IP_WINDOW_MS);
      if (kept.length) this.senders.set(ip, kept); else this.senders.delete(ip);
    }
  }

  newCode() {
    for (let tries = 0; tries < 50; tries++) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[Math.floor(this.random() * ALPHABET.length)];
      if (!this.codes.has(code)) return code;
    }
    throw new Error('No free share code');
  }

  // Keeps a sounding file. Returns { code, expiresAt, ttlSeconds } or { error, status }.
  share(file, ip = 'unknown') {
    this.prune();
    const checked = checkSoundingFile(file);
    if (checked.error) return { error: checked.error, status: 400 };
    const t = this.now(), times = this.senders.get(ip) ?? [];
    if (times.length >= PER_IP_LIMIT) return { error: 'Too many share codes for now: try again in a few minutes', status: 429 };
    this.senders.set(ip, [...times, t]);
    while (this.codes.size >= MAX_CODES) this.codes.delete(this.codes.keys().next().value); // (Map keeps insertion order)
    const code = this.newCode(), expires = t + TTL_MS;
    this.codes.set(code, { text: checked.text, expires, title: file.title ?? null });
    return { code, expiresAt: new Date(expires).toISOString(), ttlSeconds: Math.round(TTL_MS / 1000) };
  }

  // The kept file's JSON text, or null (unknown or expired).
  redeem(text) {
    this.prune();
    const code = normalizeCode(text);
    return code ? this.codes.get(code)?.text ?? null : null;
  }

  status() {
    this.prune();
    return { held: this.codes.size, max: MAX_CODES, ttlSeconds: Math.round(TTL_MS / 1000) };
  }
}

// The sender's address behind Railway's proxy.
export function senderOf(req) {
  return String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';
}
