/**
 * Human-readable descriptions of a config, shared by every surface that shows
 * one: the config panel, the generation confirmation, and the paste validator.
 * One formatter so the same config never reads two different ways.
 */

import type { GenerationConfig } from './generation-config';
import type { HashAlgorithmConfig } from './hash-config';

export function formatHashConfig(config: HashAlgorithmConfig, useRecommended: boolean): string {
  if (useRecommended) {
    return 'Recommended (argon2id)';
  }
  switch (config.algorithm) {
    case 'argon2id':
      return `Argon2id (${config.memoryCost / 1024}MB, ${config.timeCost} iter, p=${config.parallelism})`;
    case 'scrypt':
      return `scrypt (N=2^${Math.log2(config.N).toFixed(0)}, r=${config.r}, p=${config.p})`;
    case 'bcrypt':
      return `bcrypt (cost=${config.cost})`;
    case 'pbkdf2':
      return `PBKDF2-${config.hash.toUpperCase()} (${config.iterations.toLocaleString()} iter)`;
    case 'sha256':
      return 'SHA-256 (raw)';
  }
}

export interface ConfigSummaryRow {
  label: string;
  value: string;
}

/**
 * The four things a user needs to eyeball to recognize their own config.
 */
export function summarizeConfig(config: GenerationConfig): ConfigSummaryRow[] {
  return [
    { label: 'Seed phrase', value: config.seedPhrase || '(none)' },
    { label: 'Grid', value: `${config.gridRows} × ${config.gridCols}` },
    { label: 'Hash', value: formatHashConfig(config.hashAlgorithm, config.useRecommendedHash) },
    { label: 'Salt', value: config.includeSalt ? config.salt : 'Disabled' },
  ];
}
