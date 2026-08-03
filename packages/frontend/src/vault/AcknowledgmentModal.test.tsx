// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';

/**
 * The vault flow makes the user confirm they have saved their config before
 * anything is encrypted with it, so that step has to offer both ways of saving
 * one — the JSON download and the copyable string.
 */

import AcknowledgmentModal from './AcknowledgmentModal';
import { configToString } from '../config-string';
import { DEFAULT_CONFIG } from '../generation-config';

afterEach(() => {
  cleanup();
});

function openConfigStage() {
  render(
    <AcknowledgmentModal
      isOpen
      onConfirm={() => {}}
      onClose={() => {}}
      includeSalt={false}
      fullConfig={DEFAULT_CONFIG}
    />
  );
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
}

describe('AcknowledgmentModal config stage', () => {
  it('offers the config string alongside the JSON download', () => {
    openConfigStage();

    expect(screen.getByRole('button', { name: 'Download Configuration (JSON)' })).toBeTruthy();
    expect(screen.getByText(configToString(DEFAULT_CONFIG))).toBeTruthy();
  });
});
