/**
 * The copyable config string. Shown anywhere we ask the user to save their
 * configuration, alongside the JSON download.
 */

import { useMemo, useRef, useState } from 'react';
import type { GenerationConfig } from '../generation-config';
import {
  CONFIG_STRING_CHECKSUM_BITS,
  ConfigStringError,
  configToString,
} from '../config-string';
import './ConfigStringBox.css';

type CopyState = 'idle' | 'copied' | 'manual';

export default function ConfigStringBox({
  config,
  title = 'Configuration string',
}: {
  config: GenerationConfig;
  title?: string;
}) {
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const valueRef = useRef<HTMLElement>(null);

  const encoded = useMemo(() => {
    try {
      return { string: configToString(config), error: null };
    } catch (err) {
      const message =
        err instanceof ConfigStringError
          ? err.message
          : 'This configuration cannot be written as a string';
      return { string: null, error: message };
    }
  }, [config]);

  if (encoded.error !== null) {
    return (
      <div className="config-string-box config-string-box-error">
        <span className="config-string-icon">⚠</span>
        <span>{encoded.error} Download the JSON instead.</span>
      </div>
    );
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(encoded.string);
      setCopyState('copied');
      setTimeout(() => setCopyState('idle'), 1500);
    } catch {
      // Clipboard access needs a secure context and a permissive browser.
      // Select the text so the user can still copy it by hand rather than
      // leaving them thinking they saved something they did not.
      selectElement(valueRef.current);
      setCopyState('manual');
    }
  };

  return (
    <div className="config-string-box">
      <div className="config-string-header">
        <span className="config-string-title">{title}</span>
        <button className="config-string-copy" onClick={handleCopy} title="Copy configuration string">
          {copyState === 'copied' ? '✓ Copied' : '⧉ Copy'}
        </button>
      </div>
      <code className="config-string-value" ref={valueRef}>
        {encoded.string}
      </code>
      {copyState === 'manual' ? (
        <div className="config-string-note config-string-note-warning">
          Could not reach the clipboard — the string is selected, copy it with Ctrl+C (⌘C).
        </div>
      ) : (
        <div className="config-string-note">
          Contains everything except your password, plus a {CONFIG_STRING_CHECKSUM_BITS}-bit checksum.
          Paste it back into Recover or Configuration and the app will tell you whether it arrived intact.
        </div>
      )}
    </div>
  );
}

function selectElement(element: HTMLElement | null): void {
  if (!element) return;
  const range = document.createRange();
  range.selectNodeContents(element);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}
