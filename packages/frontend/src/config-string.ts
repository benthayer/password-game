/**
 * Compact, checksummed string encoding of GenerationConfig.
 *
 * A config is not secret, but it is load-bearing: without it a perfectly
 * remembered password derives nothing. The JSON file is the durable copy;
 * this string is the copy you can paste into a note, an email, or a password
 * manager — and for a default config, write down by hand.
 *
 * Format:  PG1-<base64url(body || checksum)>
 *
 *   body      compact binary encoding of the seven derivation fields
 *   checksum  first 4 bytes of SHA-256(PREFIX || body)
 *
 * The prefix is covered by the checksum, so a string from a future format
 * version can never be silently decoded as this one. The checksum is what
 * lets the paste validator say "this is intact" instead of merely "this
 * parsed": 32 bits leaves a ~1-in-4-billion chance that a mangled paste
 * validates anyway.
 *
 * Body layout:
 *   u8       flags — bit0 useRecommendedHash, bit1 includeSalt,
 *                    bit2 hash params are the defaults for this algorithm
 *   u8       gridRows
 *   u8       gridCols
 *   u8       algorithm id (index into ALGORITHM_BY_ID)
 *   varint*  algorithm params, omitted entirely when flags bit2 is set
 *   varint   seedPhrase length in UTF-8 bytes, then those bytes
 *   varint   salt length in UTF-8 bytes, then those bytes
 *
 * Encoding is exact and lossless in both directions — seedPhrase and salt are
 * derivation inputs, and nothing here may normalize a field (an empty salt
 * alongside includeSalt: false is still a distinct config identity). The
 * round-trip is pinned by config-string.test.ts, and the encoding itself is
 * pinned by golden strings there for the same reason as derivation-lock.
 */

import CryptoJS from 'crypto-js';
import type { GenerationConfig } from './generation-config';
import type { HashAlgorithm, HashAlgorithmConfig, Pbkdf2Config } from './hash-config';
import { getDefaultConfigForAlgorithm } from './hash-config';
import { canonicalStringify } from './crypto-utils';

export const CONFIG_STRING_PREFIX = 'PG1-';
export const CONFIG_STRING_CHECKSUM_BITS = 32;

const CHECKSUM_BYTES = CONFIG_STRING_CHECKSUM_BITS / 8;

/** Order is part of the wire format — never reorder, only append. */
const ALGORITHM_BY_ID: HashAlgorithm[] = ['argon2id', 'scrypt', 'bcrypt', 'pbkdf2', 'sha256'];
const PBKDF2_HASH_BY_ID: Pbkdf2Config['hash'][] = ['sha256', 'sha512'];

const FLAG_RECOMMENDED_HASH = 1 << 0;
const FLAG_INCLUDE_SALT = 1 << 1;
const FLAG_DEFAULT_HASH_PARAMS = 1 << 2;
const KNOWN_FLAGS = FLAG_RECOMMENDED_HASH | FLAG_INCLUDE_SALT | FLAG_DEFAULT_HASH_PARAMS;

/** flags + rows + cols + algorithm id + two empty length-prefixed strings. */
const MIN_BODY_BYTES = 6;

const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

// ============================================================
// Errors
// ============================================================

export type ConfigStringErrorKind =
  | 'empty'      // nothing to validate yet
  | 'prefix'     // not a config string at all
  | 'version'    // a config string, but from a format we don't understand
  | 'charset'    // contains characters a config string can't contain
  | 'malformed'  // right shape, wrong length
  | 'checksum'   // altered or incompletely copied
  | 'field';     // checksum-valid but contains a value we can't represent

export class ConfigStringError extends Error {
  readonly kind: ConfigStringErrorKind;

  constructor(kind: ConfigStringErrorKind, message: string) {
    super(message);
    this.name = 'ConfigStringError';
    this.kind = kind;
  }
}

// ============================================================
// Export
// ============================================================

export function configToString(config: GenerationConfig): string {
  const body = encodeBody(config);
  const checksum = checksumOf(body);

  const bytes = new Uint8Array(body.length + checksum.length);
  bytes.set(body, 0);
  bytes.set(checksum, body.length);

  return CONFIG_STRING_PREFIX + base64UrlEncode(bytes);
}

function encodeBody(config: GenerationConfig): Uint8Array {
  const algorithmId = ALGORITHM_BY_ID.indexOf(config.hashAlgorithm.algorithm);
  if (algorithmId < 0) {
    throw new ConfigStringError(
      'field',
      `Cannot encode unknown hash algorithm "${config.hashAlgorithm.algorithm}"`
    );
  }

  // The common case is untouched hash parameters, so spend a flag bit instead
  // of five bytes on them. Compared by canonical form so key order can't
  // accidentally make defaults look customized.
  const usesDefaultParams =
    canonicalStringify(config.hashAlgorithm) ===
    canonicalStringify(getDefaultConfigForAlgorithm(config.hashAlgorithm.algorithm));

  let flags = 0;
  if (config.useRecommendedHash) flags |= FLAG_RECOMMENDED_HASH;
  if (config.includeSalt) flags |= FLAG_INCLUDE_SALT;
  if (usesDefaultParams) flags |= FLAG_DEFAULT_HASH_PARAMS;

  const writer = new ByteWriter();
  writer.u8(flags, 'flags');
  writer.u8(config.gridRows, 'gridRows');
  writer.u8(config.gridCols, 'gridCols');
  writer.u8(algorithmId, 'algorithm');
  if (!usesDefaultParams) {
    for (const [name, value] of hashParams(config.hashAlgorithm)) {
      writer.varint(value, name);
    }
  }
  writer.text(config.seedPhrase, 'seedPhrase');
  writer.text(config.salt, 'salt');

  return writer.finish();
}

/** Parameters in wire order, as [name, value] pairs for error messages. */
function hashParams(algorithm: HashAlgorithmConfig): Array<[string, number]> {
  switch (algorithm.algorithm) {
    case 'argon2id':
      return [
        ['memoryCost', algorithm.memoryCost],
        ['timeCost', algorithm.timeCost],
        ['parallelism', algorithm.parallelism],
      ];
    case 'scrypt':
      return [['N', algorithm.N], ['r', algorithm.r], ['p', algorithm.p]];
    case 'bcrypt':
      return [['cost', algorithm.cost]];
    case 'pbkdf2': {
      const hashId = PBKDF2_HASH_BY_ID.indexOf(algorithm.hash);
      if (hashId < 0) {
        throw new ConfigStringError('field', `Cannot encode unknown PBKDF2 hash "${algorithm.hash}"`);
      }
      return [['iterations', algorithm.iterations], ['hash', hashId]];
    }
    case 'sha256':
      return [];
  }
}

// ============================================================
// Import
// ============================================================

/**
 * Non-throwing form for live paste validation. Returns the decoded config on
 * success so the caller can show the user what they pasted before applying it.
 */
export type ConfigStringValidation =
  | { status: 'empty' }
  | { status: 'valid'; config: GenerationConfig }
  | { status: 'invalid'; kind: ConfigStringErrorKind; message: string };

export function validateConfigString(input: string): ConfigStringValidation {
  try {
    return { status: 'valid', config: parseConfigString(input) };
  } catch (err) {
    if (err instanceof ConfigStringError) {
      if (err.kind === 'empty') return { status: 'empty' };
      return { status: 'invalid', kind: err.kind, message: err.message };
    }
    throw err;
  }
}

export function parseConfigString(input: string): GenerationConfig {
  const cleaned = stripFormatting(input);
  if (cleaned === '') {
    throw new ConfigStringError('empty', 'Paste a configuration string');
  }

  const payload = stripPrefix(cleaned);
  const bytes = base64UrlDecode(payload);

  if (bytes.length < MIN_BODY_BYTES + CHECKSUM_BYTES) {
    throw new ConfigStringError(
      'malformed',
      'Configuration string is too short to be complete — it looks like only part of it was copied'
    );
  }

  // Verify integrity before reading any field, so that a field-level error
  // always means a genuine format mismatch rather than a mistyped character.
  const body = bytes.subarray(0, bytes.length - CHECKSUM_BYTES);
  const found = bytes.subarray(bytes.length - CHECKSUM_BYTES);
  if (!bytesEqual(found, checksumOf(body))) {
    throw new ConfigStringError(
      'checksum',
      'Checksum does not match — the string was altered or copied incompletely. ' +
        'Check for missing characters at either end.'
    );
  }

  return decodeBody(body);
}

/**
 * Copy-paste survives worse than you would hope: mail clients wrap lines,
 * chat apps insert non-breaking spaces, and people paste with the trailing
 * period of the sentence they found the string in. None of these characters
 * can appear inside a config string, so dropping them can only ever recover a
 * string that was otherwise fine.
 */
function stripFormatting(input: string): string {
  return input
    .replace(/[\s\u00a0\u200b-\u200d\ufeff]+/g, '')
    .replace(/^["'`<>(\[]+/, '')
    .replace(/["'`<>)\],;.]+$/, '');
}

function stripPrefix(cleaned: string): string {
  const match = /^([A-Za-z]+)(\d+)-/.exec(cleaned);
  const [matched, name = '', version = ''] = match ?? [];
  if (matched === undefined || name.toUpperCase() !== 'PG') {
    throw new ConfigStringError(
      'prefix',
      `That is not a configuration string — one always starts with "${CONFIG_STRING_PREFIX}"`
    );
  }
  if (version !== '1') {
    throw new ConfigStringError(
      'version',
      `This configuration string uses format version ${version}, which this version of the app ` +
        'cannot read. Use a newer version of the app.'
    );
  }
  return cleaned.slice(matched.length);
}

function decodeBody(body: Uint8Array): GenerationConfig {
  const reader = new ByteReader(body);

  const flags = reader.u8();
  if ((flags & ~KNOWN_FLAGS) !== 0) {
    throw new ConfigStringError(
      'field',
      'Configuration string sets an option this version of the app does not know about'
    );
  }

  const gridRows = readDimension(reader, 'rows');
  const gridCols = readDimension(reader, 'columns');
  const hashAlgorithm = readHashAlgorithm(
    reader,
    reader.u8(),
    (flags & FLAG_DEFAULT_HASH_PARAMS) !== 0
  );
  const seedPhrase = reader.text();
  const salt = reader.text();

  if (reader.remaining > 0) {
    throw new ConfigStringError('malformed', 'Configuration string has unexpected extra data at the end');
  }

  return {
    seedPhrase,
    gridRows,
    gridCols,
    hashAlgorithm,
    useRecommendedHash: (flags & FLAG_RECOMMENDED_HASH) !== 0,
    includeSalt: (flags & FLAG_INCLUDE_SALT) !== 0,
    salt,
  };
}

function readDimension(reader: ByteReader, name: string): number {
  const value = reader.u8();
  if (value < 1) {
    throw new ConfigStringError('field', `Configuration string has an invalid number of grid ${name}`);
  }
  return value;
}

function readHashAlgorithm(
  reader: ByteReader,
  algorithmId: number,
  useDefaultParams: boolean
): HashAlgorithmConfig {
  const algorithm = ALGORITHM_BY_ID[algorithmId];
  if (algorithm === undefined) {
    throw new ConfigStringError(
      'field',
      'Configuration string uses a hash algorithm this version of the app does not know about'
    );
  }
  if (useDefaultParams) {
    return getDefaultConfigForAlgorithm(algorithm);
  }

  // Read into locals first: these must be consumed in the same order
  // hashParams() writes them, and property order in an object literal is too
  // easy to shuffle by accident.
  switch (algorithm) {
    case 'argon2id': {
      const memoryCost = reader.varint();
      const timeCost = reader.varint();
      const parallelism = reader.varint();
      return { algorithm, memoryCost, timeCost, parallelism };
    }
    case 'scrypt': {
      const N = reader.varint();
      const r = reader.varint();
      const p = reader.varint();
      return { algorithm, N, r, p };
    }
    case 'bcrypt': {
      const cost = reader.varint();
      return { algorithm, cost };
    }
    case 'pbkdf2': {
      const iterations = reader.varint();
      const hashId = reader.varint();
      const hash = PBKDF2_HASH_BY_ID[hashId];
      if (hash === undefined) {
        throw new ConfigStringError(
          'field',
          'Configuration string uses a PBKDF2 hash this version of the app does not know about'
        );
      }
      return { algorithm, iterations, hash };
    }
    case 'sha256':
      return { algorithm };
  }
}

// ============================================================
// Checksum
// ============================================================

function checksumOf(body: Uint8Array): Uint8Array {
  const prefix = new TextEncoder().encode(CONFIG_STRING_PREFIX);
  const input = new Uint8Array(prefix.length + body.length);
  input.set(prefix, 0);
  input.set(body, prefix.length);

  const digest = CryptoJS.SHA256(CryptoJS.lib.WordArray.create(input)).toString();
  const checksum = new Uint8Array(CHECKSUM_BYTES);
  for (let i = 0; i < CHECKSUM_BYTES; i++) {
    checksum[i] = parseInt(digest.slice(i * 2, i * 2 + 2), 16);
  }
  return checksum;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  return a.every((byte, i) => byte === b[i]);
}

// ============================================================
// Byte-level primitives
// ============================================================

class ByteWriter {
  private readonly out: number[] = [];

  u8(value: number, name: string): void {
    if (!Number.isInteger(value) || value < 0 || value > 255) {
      throw new ConfigStringError('field', `Cannot encode ${name}: ${value} is out of range`);
    }
    this.out.push(value);
  }

  /** Unsigned LEB128, division-based so it holds values above 2^32. */
  varint(value: number, name: string): void {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new ConfigStringError('field', `Cannot encode ${name}: ${value} is not a whole number ≥ 0`);
    }
    let rest = value;
    do {
      const byte = rest % 128;
      rest = Math.floor(rest / 128);
      this.out.push(rest > 0 ? byte | 0x80 : byte);
    } while (rest > 0);
  }

  text(value: string, name: string): void {
    const bytes = new TextEncoder().encode(value);

    // TextEncoder substitutes U+FFFD for unpaired surrogates, which would
    // change a derivation input without anyone noticing. Refusing to encode is
    // the only safe answer: a config string that quietly differs from the
    // config it came from is worse than no config string at all.
    if (new TextDecoder().decode(bytes) !== value) {
      throw new ConfigStringError(
        'field',
        `Cannot encode ${name}: it contains a character that is not valid text ` +
          '(an unpaired surrogate). Retype the field and try again.'
      );
    }

    this.varint(bytes.length, `${name} length`);
    for (const byte of bytes) this.out.push(byte);
  }

  finish(): Uint8Array {
    return new Uint8Array(this.out);
  }
}

class ByteReader {
  private offset = 0;

  constructor(private readonly bytes: Uint8Array) {}

  get remaining(): number {
    return this.bytes.length - this.offset;
  }

  u8(): number {
    const byte = this.bytes[this.offset++];
    if (byte === undefined) {
      throw new ConfigStringError('malformed', 'Configuration string ended sooner than expected');
    }
    return byte;
  }

  varint(): number {
    let result = 0;
    let multiplier = 1;
    for (let i = 0; i < 8; i++) {
      const byte = this.u8();
      result += (byte & 0x7f) * multiplier;
      if (!Number.isSafeInteger(result)) break;
      if ((byte & 0x80) === 0) return result;
      multiplier *= 128;
    }
    throw new ConfigStringError('field', 'Configuration string contains a number too large to read');
  }

  text(): string {
    const length = this.varint();
    if (length > this.remaining) {
      throw new ConfigStringError('malformed', 'Configuration string ended in the middle of a value');
    }
    const bytes = this.bytes.subarray(this.offset, this.offset + length);
    this.offset += length;
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }
}

// ============================================================
// base64url (unpadded)
// ============================================================

function base64UrlEncode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const left = bytes.length - i;
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;

    out += BASE64URL[b0 >> 2];
    out += BASE64URL[((b0 & 0b11) << 4) | (b1 >> 4)];
    if (left > 1) out += BASE64URL[((b1 & 0b1111) << 2) | (b2 >> 6)];
    if (left > 2) out += BASE64URL[b2 & 0b111111];
  }
  return out;
}

function base64UrlDecode(text: string): Uint8Array {
  // A base64 group is 2, 3 or 4 characters; a remainder of 1 encodes nothing.
  if (text.length % 4 === 1) {
    throw new ConfigStringError(
      'malformed',
      'Configuration string has a leftover character — a character is missing or one too many was copied'
    );
  }

  const out: number[] = [];
  let buffer = 0;
  let bits = 0;

  for (const char of text) {
    const value = BASE64URL.indexOf(char);
    if (value < 0) {
      throw new ConfigStringError(
        'charset',
        `Configuration string contains "${char}", which is not part of a configuration string`
      );
    }
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >> bits) & 0xff);
    }
  }

  // Leftover bits are padding and must be zero; otherwise the final character
  // was altered in a way the checksum should not have to catch for us.
  if (bits > 0 && (buffer & ((1 << bits) - 1)) !== 0) {
    throw new ConfigStringError(
      'malformed',
      'The last character of the configuration string is not valid — it was altered or truncated'
    );
  }

  return new Uint8Array(out);
}
