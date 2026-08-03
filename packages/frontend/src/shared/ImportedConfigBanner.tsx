/**
 * Banner shown when the config form is bound to an imported config — either an
 * uploaded JSON file or a pasted config string. Fields are locked while bound;
 * "Edit manually" unbinds.
 */

import { describeConfigSource, type ConfigSource } from '../config-source';
import './ImportedConfigBanner.css';

export default function ImportedConfigBanner({
  source,
  onEditManually,
}: {
  source: ConfigSource;
  onEditManually: () => void;
}) {
  return (
    <div className="imported-config-banner">
      <span className="imported-config-icon">🔒</span>
      <span className="imported-config-text">
        Using configuration from {describeConfigSource(source)} — fields are locked
      </span>
      <button className="imported-config-unlock" onClick={onEditManually}>
        Edit manually
      </button>
    </div>
  );
}
