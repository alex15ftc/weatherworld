// Sounding share codes (server/ShareCodes.js): kept for 30 minutes, any number of uses, look-alike-free codes,
// a cap on how many are held and on how many one sender makes.
import assert from 'node:assert/strict';
import { ALPHABET, MAX_CODES, PER_IP_LIMIT, ShareCodes, TTL_MS, checkSoundingFile, normalizeCode } from '../server/ShareCodes.js';

const levels = Array.from({ length: 20 }, (_, i) => ({ p: 950 - i * 40, heightM: 500 + i * 600, t: 25 - i * 5, td: 18 - i * 6, dir: 180 + i * 4, spd: 10 + i * 3 }));
const file = { format: 'high-risk-sounding', version: 1, title: 'Elm City', levels };

assert.ok(!/[01OIL]/.test(ALPHABET), 'no look-alike characters');
assert.equal(normalizeCode('k7q-x4m'), 'K7QX4M');
assert.equal(normalizeCode('K7QX4'), null, 'too short');
assert.equal(normalizeCode('K7QX40'), null, '0 is not in the alphabet');

assert.ok(checkSoundingFile(file).text);
assert.match(checkSoundingFile({ ...file, format: 'other' }).error, /Not a High Risk/);
assert.match(checkSoundingFile({ ...file, levels: levels.slice(0, 3) }).error, /levels/);
assert.match(checkSoundingFile({ ...file, version: 2 }).error, /version/);

let now = 1_000_000;
const codes = new ShareCodes({ now: () => now });
const shared = codes.share(file, '1.2.3.4');
assert.equal(shared.code.length, 6);
assert.equal(shared.ttlSeconds, 1800);
// redeemed as typed, more than once
assert.equal(JSON.parse(codes.redeem(shared.code.toLowerCase())).title, 'Elm City');
assert.ok(codes.redeem(shared.code), 'a code can be used again');
assert.equal(codes.redeem('ZZZZZZ'), null);
// expiry
now += TTL_MS - 1;
assert.ok(codes.redeem(shared.code));
now += 2;
assert.equal(codes.redeem(shared.code), null, 'gone after 30 minutes');
assert.equal(codes.status().held, 0);

// a sender's limit, then free again once the window passes
const many = new ShareCodes({ now: () => now });
for (let i = 0; i < PER_IP_LIMIT; i++) assert.ok(many.share(file, '5.6.7.8').code);
assert.equal(many.share(file, '5.6.7.8').status, 429);
assert.ok(many.share(file, '9.9.9.9').code, 'another sender is not held back');
now += 11 * 60 * 1000;
assert.ok(many.share(file, '5.6.7.8').code);

// the cap: the oldest goes first
const full = new ShareCodes({ now: () => now });
const first = full.share(file, 'ip0').code;
for (let i = 1; i <= MAX_CODES; i++) full.share(file, `ip${i}`);
assert.equal(full.status().held, MAX_CODES);
assert.equal(full.redeem(first), null, 'the oldest was dropped');

console.log('share-codes: ok');
