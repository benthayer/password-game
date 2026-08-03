/**
 * Tests for the PG1 config-string format.
 *
 * Two jobs here. First, the format is pinned by golden strings: a config
 * string is a recovery artifact users write down, so a string that decoded
 * yesterday must decode forever. Unlike derivation-lock's vectors these were
 * generated from this implementation (the format is new), but from here on
 * they are load-bearing — if one of them changes, someone's saved string stops
 * working, and the fix is the code, not the golden.
 *
 * Second, the checksum promise: we tell users that if a paste validates, it is
 * intact. The mutation tests below are what makes that claim honest.
 */

import { describe, it, expect } from 'vitest';
import {
  CONFIG_STRING_PREFIX,
  ConfigStringError,
  configToString,
  parseConfigString,
  validateConfigString,
} from './config-string';
import { hashConfig } from './crypto-utils';
import { DEFAULT_CONFIG, type GenerationConfig } from './generation-config';
import {
  AVAILABLE_ALGORITHMS,
  DEFAULT_ARGON2ID_CONFIG,
  getDefaultConfigForAlgorithm,
  type HashAlgorithm,
} from './hash-config';

const SALTED_CONFIG: GenerationConfig = {
  seedPhrase: 'correct horse',
  gridRows: 3,
  gridCols: 4,
  hashAlgorithm: DEFAULT_ARGON2ID_CONFIG,
  useRecommendedHash: false,
  includeSalt: true,
  salt: 'c2FsdHkgc2FsdA==',
};

const CUSTOM_CONFIG: GenerationConfig = {
  seedPhrase: 'ünïcödé 🔐 seed',
  gridRows: 5,
  gridCols: 6,
  hashAlgorithm: { algorithm: 'pbkdf2', iterations: 1_200_000, hash: 'sha512' },
  useRecommendedHash: false,
  includeSalt: true,
  salt: 'x'.repeat(44),
};

const DEFAULT_STRING = 'PG1-BQQEAAAAjZHA0g';

// ============================================================
// Format lock
// ============================================================

describe('format lock', () => {
  it('encodes the default config to its pinned string', () => {
    expect(configToString(DEFAULT_CONFIG)).toBe(DEFAULT_STRING);
  });

  it('encodes the seeded+salted config to its pinned string', () => {
    expect(configToString(SALTED_CONFIG)).toBe(
      'PG1-BgMEAA1jb3JyZWN0IGhvcnNlEGMyRnNkSGtnYzJGc2RBPT3YJ8Cw'
    );
  });

  it('encodes a fully customized config to its pinned string', () => {
    expect(configToString(CUSTOM_CONFIG)).toBe(
      'PG1-AgUGA4CfSQEVw7xuw69jw7Zkw6kg8J-UkCBzZWVkLHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4w4lDrw'
    );
  });

  it('decodes the pinned strings back to their configs', () => {
    expect(parseConfigString(DEFAULT_STRING)).toEqual(DEFAULT_CONFIG);
    expect(parseConfigString(configToString(SALTED_CONFIG))).toEqual(SALTED_CONFIG);
    expect(parseConfigString(configToString(CUSTOM_CONFIG))).toEqual(CUSTOM_CONFIG);
  });

  it('keeps a default config short enough to write down by hand', () => {
    expect(configToString(DEFAULT_CONFIG).length).toBeLessThanOrEqual(24);
  });
});

// ============================================================
// Round-trip fidelity
// ============================================================

describe('round-trip fidelity', () => {
  const cases: Array<[string, GenerationConfig]> = [
    ['default', DEFAULT_CONFIG],
    ['seeded + salted', SALTED_CONFIG],
    ['fully customized', CUSTOM_CONFIG],
    ['1x1 grid', { ...DEFAULT_CONFIG, gridRows: 1, gridCols: 1 }],
    ['10x10 grid', { ...DEFAULT_CONFIG, gridRows: 10, gridCols: 10 }],
    ['255x255 grid', { ...DEFAULT_CONFIG, gridRows: 255, gridCols: 255 }],
    ['empty seed phrase', { ...DEFAULT_CONFIG, seedPhrase: '' }],
    ['whitespace-bearing seed phrase', { ...DEFAULT_CONFIG, seedPhrase: 'two  spaces\tand a tab' }],
    ['emoji seed phrase', { ...DEFAULT_CONFIG, seedPhrase: '👩‍👩‍👧‍👦 family' }],
    ['long seed phrase', { ...DEFAULT_CONFIG, seedPhrase: 'word '.repeat(200) }],
    ['1GB argon2id', {
      ...DEFAULT_CONFIG,
      hashAlgorithm: { algorithm: 'argon2id', memoryCost: 1048576, timeCost: 12, parallelism: 4 },
    }],
    ['scrypt 2^20', {
      ...DEFAULT_CONFIG,
      hashAlgorithm: { algorithm: 'scrypt', N: 1048576, r: 8, p: 1 },
    }],
    ['bcrypt cost 31', {
      ...DEFAULT_CONFIG,
      hashAlgorithm: { algorithm: 'bcrypt', cost: 31 },
    }],
    ['raw sha256', { ...DEFAULT_CONFIG, hashAlgorithm: { algorithm: 'sha256' } }],
    ['params above 2^32', {
      ...DEFAULT_CONFIG,
      hashAlgorithm: { algorithm: 'pbkdf2', iterations: 2 ** 40, hash: 'sha256' },
    }],
  ];

  for (const [name, config] of cases) {
    it(`round-trips ${name} exactly`, () => {
      expect(parseConfigString(configToString(config))).toEqual(config);
    });

    it(`preserves the derivation identity of ${name}`, () => {
      expect(hashConfig(parseConfigString(configToString(config)))).toBe(hashConfig(config));
    });
  }

  // Every algorithm needs a wire id, both at its defaults (params elided) and
  // with params written out.
  for (const algorithm of AVAILABLE_ALGORITHMS) {
    it(`round-trips ${algorithm} at its defaults`, () => {
      const config = { ...DEFAULT_CONFIG, hashAlgorithm: getDefaultConfigForAlgorithm(algorithm) };
      expect(parseConfigString(configToString(config))).toEqual(config);
    });
  }

  it('does not normalize a non-empty salt away when includeSalt is false', () => {
    // A config's identity hash covers the salt field regardless of the
    // includeSalt flag, so "tidying" this up would silently break recovery.
    const config: GenerationConfig = { ...DEFAULT_CONFIG, includeSalt: false, salt: 'left over' };
    const parsed = parseConfigString(configToString(config));
    expect(parsed).toEqual(config);
    expect(hashConfig(parsed)).toBe(hashConfig(config));
    expect(configToString(config)).not.toBe(configToString({ ...config, salt: '' }));
  });

  it('gives every distinct config a distinct string', () => {
    const variants: GenerationConfig[] = [
      DEFAULT_CONFIG,
      { ...DEFAULT_CONFIG, seedPhrase: 'x' },
      { ...DEFAULT_CONFIG, gridRows: 5 },
      { ...DEFAULT_CONFIG, gridCols: 5 },
      { ...DEFAULT_CONFIG, useRecommendedHash: false },
      { ...DEFAULT_CONFIG, includeSalt: true },
      { ...DEFAULT_CONFIG, salt: 'abc' },
      { ...DEFAULT_CONFIG, hashAlgorithm: { ...DEFAULT_ARGON2ID_CONFIG, timeCost: 4 } },
    ];
    const strings = variants.map(configToString);
    expect(new Set(strings).size).toBe(variants.length);
  });

  it('treats hash params equal to the defaults as defaults, whatever the key order', () => {
    const reordered = {
      parallelism: DEFAULT_ARGON2ID_CONFIG.parallelism,
      timeCost: DEFAULT_ARGON2ID_CONFIG.timeCost,
      algorithm: 'argon2id' as const,
      memoryCost: DEFAULT_ARGON2ID_CONFIG.memoryCost,
    };
    expect(configToString({ ...DEFAULT_CONFIG, hashAlgorithm: reordered })).toBe(DEFAULT_STRING);
  });

  it('round-trips pseudorandom configs', () => {
    let seed = 0x5eed;
    const next = (max: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % max;
    };
    // Split by code point, not by UTF-16 unit — indexing into the raw string
    // would hand out half of the emoji and produce text that cannot be encoded.
    const alphabet = [...' abcXYZ019+/=äé🔐'];

    for (let i = 0; i < 250; i++) {
      const algorithm = AVAILABLE_ALGORITHMS[next(AVAILABLE_ALGORITHMS.length)] as HashAlgorithm;
      const text = (length: number) =>
        Array.from({ length }, () => alphabet[next(alphabet.length)]).join('');

      const config: GenerationConfig = {
        seedPhrase: text(next(30)),
        gridRows: 1 + next(10),
        gridCols: 1 + next(10),
        hashAlgorithm: withRandomParams(algorithm, next),
        useRecommendedHash: next(2) === 0,
        includeSalt: next(2) === 0,
        salt: text(next(50)),
      };

      expect(parseConfigString(configToString(config))).toEqual(config);
    }
  });
});

function withRandomParams(algorithm: HashAlgorithm, next: (max: number) => number) {
  switch (algorithm) {
    case 'argon2id':
      return {
        algorithm,
        memoryCost: 1 + next(2 ** 21),
        timeCost: 1 + next(50),
        parallelism: 1 + next(16),
      } as const;
    case 'scrypt':
      return { algorithm, N: 2 ** (10 + next(11)), r: 1 + next(32), p: 1 + next(8) } as const;
    case 'bcrypt':
      return { algorithm, cost: 4 + next(28) } as const;
    case 'pbkdf2':
      return {
        algorithm,
        iterations: 1 + next(2 ** 24),
        hash: next(2) === 0 ? ('sha256' as const) : ('sha512' as const),
      } as const;
    case 'sha256':
      return { algorithm } as const;
  }
}

// ============================================================
// Paste tolerance
// ============================================================

describe('paste tolerance', () => {
  const wrapped = `PG1-BgMEAA1jb3JyZW\nN0IGhvcnNlEGMyRnNk\nSGtnYzJGc2RBPT3YJ8Cw`;

  it('accepts a string that was wrapped across lines', () => {
    expect(parseConfigString(wrapped)).toEqual(SALTED_CONFIG);
  });

  it('accepts surrounding whitespace, tabs and non-breaking spaces', () => {
    expect(parseConfigString(`\t  ${DEFAULT_STRING}  \n`)).toEqual(DEFAULT_CONFIG);
  });

  it('accepts zero-width characters and a BOM smuggled in by a chat client', () => {
    expect(parseConfigString(`﻿PG1-​BQQEAAAAjZHA0g`)).toEqual(DEFAULT_CONFIG);
  });

  it('accepts a string quoted or ending a sentence', () => {
    expect(parseConfigString(`"${DEFAULT_STRING}"`)).toEqual(DEFAULT_CONFIG);
    expect(parseConfigString(`${DEFAULT_STRING}.`)).toEqual(DEFAULT_CONFIG);
    expect(parseConfigString(`<${DEFAULT_STRING}>`)).toEqual(DEFAULT_CONFIG);
    expect(parseConfigString(`${DEFAULT_STRING},`)).toEqual(DEFAULT_CONFIG);
  });

  it('accepts a lower-cased prefix', () => {
    expect(parseConfigString(DEFAULT_STRING.replace('PG1-', 'pg1-'))).toEqual(DEFAULT_CONFIG);
  });

  it('does not lower-case the payload, which is case-sensitive', () => {
    expect(() => parseConfigString(DEFAULT_STRING.toLowerCase())).toThrow(ConfigStringError);
  });
});

// ============================================================
// Rejection
// ============================================================

describe('rejection', () => {
  /**
   * Several kinds can be the honest answer for a mangled string — a truncation
   * that lands on a base64 group boundary is a checksum failure, one that does
   * not is a length failure — so the acceptable kinds are listed per case. What
   * is never acceptable is not being rejected at all.
   */
  const rejects = (input: string, ...kinds: string[]) => {
    let thrown: unknown;
    try {
      parseConfigString(input);
    } catch (err) {
      thrown = err;
    }
    expect(thrown, `expected ${JSON.stringify(input)} to be rejected`).toBeInstanceOf(
      ConfigStringError
    );
    expect(kinds).toContain((thrown as ConfigStringError).kind);
  };

  it('rejects an empty or whitespace-only paste as empty', () => {
    rejects('', 'empty');
    rejects('   \n\t ', 'empty');
  });

  it('rejects something that is not a config string', () => {
    rejects('hello world', 'prefix');
    rejects('BQQEAAAAjZHA0g', 'prefix');
    rejects('{"version":1,"seedPhrase":""}', 'prefix');
    rejects('XY1-BQQEAAAAjZHA0g', 'prefix');
  });

  it('rejects a future format version by name', () => {
    rejects('PG2-BQQEAAAAjZHA0g', 'version');
    rejects('PG17-BQQEAAAAjZHA0g', 'version');
  });

  it('names the offending character when the payload has one', () => {
    let thrown: ConfigStringError | undefined;
    try {
      parseConfigString('PG1-BQQEAAAA*ZHA0g');
    } catch (err) {
      thrown = err as ConfigStringError;
    }
    expect(thrown?.kind).toBe('charset');
    expect(thrown?.message).toContain('"*"');
  });

  it('rejects a truncated string', () => {
    rejects(DEFAULT_STRING.slice(0, -1), 'malformed', 'checksum');
    rejects(DEFAULT_STRING.slice(0, -2), 'malformed', 'checksum');
    rejects('PG1-BQQE', 'malformed');
    rejects('PG1-', 'malformed');
  });

  it('rejects a string with extra characters appended', () => {
    rejects(DEFAULT_STRING + 'AA', 'checksum');
    rejects(DEFAULT_STRING + 'A', 'checksum');
  });

  it('rejects a single altered character', () => {
    rejects('PG1-BQQEBAAAjZHA0g', 'checksum');
  });

  it('rejects two transposed characters', () => {
    const transposed =
      DEFAULT_STRING.slice(0, 7) + DEFAULT_STRING[8] + DEFAULT_STRING[7] + DEFAULT_STRING.slice(9);
    expect(transposed).not.toBe(DEFAULT_STRING);
    rejects(transposed, 'checksum');
  });

  it('refuses to encode text that is not valid UTF-16, rather than corrupting it', () => {
    // TextEncoder would silently substitute U+FFFD here, changing a derivation
    // input. Both derivation-input strings are guarded.
    expect(() => configToString({ ...DEFAULT_CONFIG, seedPhrase: 'lone \ud800 surrogate' })).toThrow(
      /seedPhrase/
    );
    expect(() => configToString({ ...DEFAULT_CONFIG, salt: '\udfff' })).toThrow(/salt/);
  });

  it('refuses to encode a config it cannot represent faithfully', () => {
    expect(() => configToString({ ...DEFAULT_CONFIG, gridRows: 256 })).toThrow(ConfigStringError);
    expect(() => configToString({ ...DEFAULT_CONFIG, gridRows: 4.5 })).toThrow(ConfigStringError);
    expect(() =>
      configToString({
        ...DEFAULT_CONFIG,
        hashAlgorithm: { algorithm: 'bcrypt', cost: -1 },
      })
    ).toThrow(ConfigStringError);
    expect(() =>
      configToString({
        ...DEFAULT_CONFIG,
        hashAlgorithm: { algorithm: 'blake3' } as unknown as GenerationConfig['hashAlgorithm'],
      })
    ).toThrow(ConfigStringError);
  });
});

// ============================================================
// The checksum promise
// ============================================================

describe('checksum promise', () => {
  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

  it('never silently accepts any single-character substitution', () => {
    const payload = DEFAULT_STRING.slice(CONFIG_STRING_PREFIX.length);
    let accepted = 0;

    for (let i = 0; i < payload.length; i++) {
      for (const char of ALPHABET) {
        if (char === payload[i]) continue;
        const mutated =
          CONFIG_STRING_PREFIX + payload.slice(0, i) + char + payload.slice(i + 1);
        const result = validateConfigString(mutated);
        if (result.status === 'valid') {
          accepted++;
          // A collision would have to decode to something *else*; decoding
          // back to the original config would mean the checksum is not
          // actually covering the body.
          expect(result.config).not.toEqual(DEFAULT_CONFIG);
        }
      }
    }

    expect(accepted).toBe(0);
  });

  it('never silently accepts a single-character deletion or duplication', () => {
    const payload = DEFAULT_STRING.slice(CONFIG_STRING_PREFIX.length);

    for (let i = 0; i < payload.length; i++) {
      const deleted = CONFIG_STRING_PREFIX + payload.slice(0, i) + payload.slice(i + 1);
      const duplicated =
        CONFIG_STRING_PREFIX + payload.slice(0, i) + payload[i] + payload.slice(i);

      expect(validateConfigString(deleted).status).toBe('invalid');
      expect(validateConfigString(duplicated).status).toBe('invalid');
    }
  });

  it('rejects every truncation of a long string', () => {
    const full = configToString(CUSTOM_CONFIG);
    for (let length = CONFIG_STRING_PREFIX.length; length < full.length; length++) {
      expect(validateConfigString(full.slice(0, length)).status).toBe('invalid');
    }
  });
});

// ============================================================
// Validator surface used by the UI
// ============================================================

describe('validateConfigString', () => {
  it('reports empty input as empty rather than an error', () => {
    expect(validateConfigString('')).toEqual({ status: 'empty' });
    expect(validateConfigString('  ')).toEqual({ status: 'empty' });
  });

  it('returns the decoded config so the UI can show it before applying', () => {
    const result = validateConfigString(DEFAULT_STRING);
    expect(result.status).toBe('valid');
    expect(result.status === 'valid' && result.config).toEqual(DEFAULT_CONFIG);
  });

  it('returns a kind and a message the UI can show verbatim', () => {
    const result = validateConfigString('PG1-BQQEBAAAjZHA0g');
    expect(result).toMatchObject({ status: 'invalid', kind: 'checksum' });
    expect(result.status === 'invalid' && result.message).toMatch(/checksum/i);
  });
});
