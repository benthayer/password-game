import { useState } from 'react';
import type { GenerationConfig } from './generation-config';
import { downloadConfigAsJson } from './config-json';
import { describeConfigSource, isImported, type ConfigSource } from './config-source';
import { formatHashConfig } from './config-summary';
import { ConfigStringBox } from './shared';
import './ConfigDisplay.css';

interface ConfigDisplayProps {
  config: GenerationConfig;
  source?: ConfigSource;
}

export default function ConfigDisplay({ config, source = 'manual' }: ConfigDisplayProps) {
  const handleDownload = () => downloadConfigAsJson(config);

  return (
    <div className="config-display">
      <div className="config-header">
        <h3 className="config-title">Configuration</h3>
        {isImported(source) && (
          <span
            className="config-imported-badge"
            title={`This configuration was loaded from an ${describeConfigSource(source)}`}
          >
            🔒 From {source === 'json' ? 'uploaded JSON' : 'config string'}
          </span>
        )}
        <button
          className="config-download-button"
          onClick={handleDownload}
          title="Download configuration as JSON"
        >
          Download
        </button>
      </div>
      <div className="config-notice">
        Copy the string below, download this, or write this down! You need it for recovery.
        It does not need to be private.
      </div>
      <SeedPhraseDisplay seedPhrase={config.seedPhrase || ''} />
      <div className="config-display-item">
        <span className="config-label">Grid:</span>
        <span className="config-value">{config.gridRows} × {config.gridCols}</span>
      </div>
      <div className="config-display-item">
        <span className="config-label">Hash:</span>
        <span className="config-value">{formatHashConfig(config.hashAlgorithm, config.useRecommendedHash)}</span>
      </div>
      <SaltDisplay includeSalt={config.includeSalt} salt={config.salt} />
      <div className="config-display-string">
        <ConfigStringBox config={config} />
      </div>
    </div>
  );
}

function SeedPhraseDisplay({ seedPhrase }: { seedPhrase: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(seedPhrase);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  if (!seedPhrase) {
    return (
      <div className="config-display-item">
        <span className="config-label">Public seed phrase:</span>
        <span className="config-value config-seed-phrase seed-not-set">⚠ Not set</span>
      </div>
    );
  }

  return (
    <div className="config-display-item">
      <span className="config-label">Public seed phrase:</span>
      <div className="copyable-value-container">
        <span className="config-value config-seed-phrase">{seedPhrase}</span>
        <button 
          className="copy-button" 
          onClick={handleCopy}
          title="Copy seed phrase"
        >
          {copied ? '✓' : '⧉'}
        </button>
      </div>
    </div>
  );
}

function SaltDisplay({ includeSalt, salt }: { includeSalt: boolean; salt: string }) {
  const [copied, setCopied] = useState(false);

  if (!includeSalt) {
    return (
      <div className="config-display-item">
        <span className="config-label">Salt:</span>
        <span className="config-value config-salt salt-disabled">⚠ Disabled</span>
      </div>
    );
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(salt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="config-display-item salt-item">
      <span className="config-label">Salt:</span>
      <div className="copyable-value-container">
        <span className="config-value config-salt salt-enabled salt-value">{salt}</span>
        <button 
          className="copy-button" 
          onClick={handleCopy}
          title="Copy salt"
        >
          {copied ? '✓' : '⧉'}
        </button>
      </div>
    </div>
  );
}

