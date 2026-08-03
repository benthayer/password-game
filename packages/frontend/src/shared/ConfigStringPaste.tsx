/**
 * Paste-a-config-string field with live validation.
 *
 * The point of the checksum is that the user can tell the difference between
 * "this pasted correctly" and "this looks about right", so the validator states
 * which of the two it is before anything is applied, and shows the decoded
 * config so they can recognize it as theirs.
 */

import { useId, useMemo, useState } from 'react';
import type { GenerationConfig } from '../generation-config';
import { summarizeConfig } from '../config-summary';
import {
  CONFIG_STRING_CHECKSUM_BITS,
  CONFIG_STRING_PREFIX,
  validateConfigString,
} from '../config-string';
import './ConfigStringPaste.css';

export default function ConfigStringPaste({
  onImport,
}: {
  onImport: (config: GenerationConfig) => void;
}) {
  const [value, setValue] = useState('');
  const inputId = useId();
  const validation = useMemo(() => validateConfigString(value), [value]);

  const handleUse = () => {
    if (validation.status !== 'valid') return;
    onImport(validation.config);
    setValue('');
  };

  return (
    <div className="config-string-paste">
      <label className="config-string-paste-label" htmlFor={inputId}>
        Paste configuration string
      </label>
      <textarea
        id={inputId}
        className={`config-string-paste-input ${statusClass(validation.status)}`}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={`${CONFIG_STRING_PREFIX}…`}
        rows={2}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
      />

      {validation.status === 'empty' && (
        <div className="config-string-paste-hint">
          A configuration string starts with <code>{CONFIG_STRING_PREFIX}</code> and carries a{' '}
          {CONFIG_STRING_CHECKSUM_BITS}-bit checksum, so a paste that lost characters will be
          rejected rather than quietly accepted. Line breaks and stray spaces are fine.
        </div>
      )}

      {validation.status === 'invalid' && (
        <div className="config-string-paste-error" role="alert">
          <span className="config-string-paste-icon">⚠</span>
          <span>{validation.message}</span>
        </div>
      )}

      {validation.status === 'valid' && (
        <div className="config-string-paste-valid">
          <div className="config-string-paste-verified">
            <span className="config-string-paste-icon">✓</span>
            <span>Checksum verified — this string is complete and unaltered</span>
          </div>
          <dl className="config-string-paste-summary">
            {summarizeConfig(validation.config).map((row) => (
              <div className="config-string-paste-row" key={row.label}>
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
          <button className="config-string-paste-use" onClick={handleUse}>
            Use this configuration
          </button>
        </div>
      )}
    </div>
  );
}

function statusClass(status: 'empty' | 'valid' | 'invalid'): string {
  return status === 'empty' ? '' : `is-${status}`;
}
