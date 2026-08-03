// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';

/**
 * The paste validator is the only place a user finds out whether the config
 * string they saved survived the trip. These tests cover what it tells them:
 * that a good paste is verified rather than merely accepted, that a bad paste
 * says what is wrong, and that nothing is applied until they ask for it.
 */

import ConfigStringPaste from './ConfigStringPaste';
import { configToString } from '../config-string';
import { DEFAULT_CONFIG, type GenerationConfig } from '../generation-config';

const SALTED_CONFIG: GenerationConfig = {
  seedPhrase: 'correct horse',
  gridRows: 3,
  gridCols: 4,
  hashAlgorithm: { algorithm: 'scrypt', N: 1048576, r: 8, p: 1 },
  useRecommendedHash: false,
  includeSalt: true,
  salt: 'c2FsdHkgc2FsdA==',
};

function paste(text: string) {
  const onImport = vi.fn();
  render(<ConfigStringPaste onImport={onImport} />);
  const input = screen.getByLabelText('Paste configuration string');
  fireEvent.change(input, { target: { value: text } });
  return onImport;
}

afterEach(() => {
  cleanup();
});

describe('ConfigStringPaste', () => {
  it('confirms the checksum and previews the config before applying it', () => {
    const onImport = paste(configToString(SALTED_CONFIG));

    expect(screen.getByText(/Checksum verified/)).toBeTruthy();
    expect(screen.getByText('3 × 4')).toBeTruthy();
    expect(screen.getByText('correct horse')).toBeTruthy();
    expect(screen.getByText('scrypt (N=2^20, r=8, p=1)')).toBeTruthy();
    expect(screen.getByText('c2FsdHkgc2FsdA==')).toBeTruthy();

    // Nothing is applied by pasting alone.
    expect(onImport).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Use this configuration' }));
    expect(onImport).toHaveBeenCalledWith(SALTED_CONFIG);
  });

  it('shows the checksum failure for a string that lost a character', () => {
    const full = configToString(SALTED_CONFIG);
    const onImport = paste(full.slice(0, 20) + full.slice(21));

    expect(screen.getByRole('alert').textContent).toMatch(/checksum|complete/i);
    expect(screen.queryByText(/Checksum verified/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Use this configuration' })).toBeNull();
    expect(onImport).not.toHaveBeenCalled();
  });

  it('says what is wrong when the paste is not a config string at all', () => {
    paste('{"version":1,"seedPhrase":""}');
    expect(screen.getByRole('alert').textContent).toContain('PG1-');
  });

  it('accepts a string that a mail client wrapped across lines', () => {
    const full = configToString(SALTED_CONFIG);
    const onImport = paste(`${full.slice(0, 24)}\n  ${full.slice(24)}\n`);

    expect(screen.getByText(/Checksum verified/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Use this configuration' }));
    expect(onImport).toHaveBeenCalledWith(SALTED_CONFIG);
  });

  it('clears itself after a config is applied', () => {
    paste(configToString(DEFAULT_CONFIG));
    fireEvent.click(screen.getByRole('button', { name: 'Use this configuration' }));

    const input = screen.getByLabelText('Paste configuration string') as HTMLTextAreaElement;
    expect(input.value).toBe('');
    expect(screen.queryByText(/Checksum verified/)).toBeNull();
  });

  it('shows guidance rather than an error before anything is typed', () => {
    render(<ConfigStringPaste onImport={vi.fn()} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(/checksum/i)).toBeTruthy();
  });
});
