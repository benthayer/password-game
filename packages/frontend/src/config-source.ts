/**
 * Where the config currently in use came from.
 *
 * This is UI metadata and deliberately NOT part of GenerationConfig: that type
 * may contain only derivation inputs, because every field of it feeds the
 * identity hash (see derivation-lock.test.ts for the incident that made this
 * rule explicit).
 */

export type ConfigSource = 'manual' | 'json' | 'string';

/** An imported config is one we can trust to be exactly what was saved. */
export function isImported(source: ConfigSource): boolean {
  return source !== 'manual';
}

export function describeConfigSource(source: ConfigSource): string {
  switch (source) {
    case 'json':
      return 'uploaded JSON file';
    case 'string':
      return 'pasted configuration string';
    case 'manual':
      return 'manual entry';
  }
}
