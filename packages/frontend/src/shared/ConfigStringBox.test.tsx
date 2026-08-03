// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';

import ConfigStringBox from './ConfigStringBox';
import { configToString } from '../config-string';
import { DEFAULT_CONFIG } from '../generation-config';

function stubClipboard(writeText: () => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
}

afterEach(() => {
  cleanup();
});

describe('ConfigStringBox', () => {
  it('shows the string and copies it to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);

    render(<ConfigStringBox config={DEFAULT_CONFIG} />);
    expect(screen.getByText(configToString(DEFAULT_CONFIG))).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '⧉ Copy' }));
    expect(writeText).toHaveBeenCalledWith(configToString(DEFAULT_CONFIG));
    await waitFor(() => expect(screen.getByRole('button', { name: '✓ Copied' })).toBeTruthy());
  });

  it('tells the user to copy by hand when the clipboard is unavailable', async () => {
    // No clipboard on insecure origins — silently doing nothing here would let
    // someone believe they had saved their configuration when they had not.
    stubClipboard(() => Promise.reject(new Error('denied')));

    render(<ConfigStringBox config={DEFAULT_CONFIG} />);
    fireEvent.click(screen.getByRole('button', { name: '⧉ Copy' }));

    await waitFor(() => expect(screen.getByText(/Ctrl\+C/)).toBeTruthy());
  });

  it('points at the JSON download when a config cannot be encoded', () => {
    render(<ConfigStringBox config={{ ...DEFAULT_CONFIG, seedPhrase: 'bad \ud800 surrogate' }} />);

    expect(screen.getByText(/Download the JSON instead/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Copy/ })).toBeNull();
  });
});
