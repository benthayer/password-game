// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';
import { MemoryRouter } from 'react-router-dom';

import RecoveryModal from './RecoveryModal';
import { DEFAULT_CONFIG } from './generation-config';

function renderModal(onClose = vi.fn()) {
  render(
    <MemoryRouter>
      <RecoveryModal
        isOpen
        onClose={onClose}
        config={DEFAULT_CONFIG}
        configImportedFromJson={false}
        setConfig={() => {}}
        setSubpassword={() => {}}
      />
    </MemoryRouter>
  );
  return onClose;
}

afterEach(cleanup);

describe('RecoveryModal close behaviour', () => {
  it('× closes immediately when nothing has been changed', () => {
    const onClose = renderModal();
    fireEvent.click(screen.getByText('×'));

    expect(screen.queryByText('Yes, Close')).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('Cancel closes immediately when nothing has been changed', () => {
    const onClose = renderModal();
    fireEvent.click(screen.getByText('Cancel'));

    expect(screen.queryByText('Yes, Close')).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('asks for confirmation when the form has been edited', () => {
    const onClose = renderModal();
    fireEvent.change(screen.getByLabelText('Public Seed Phrase'), {
      target: { value: 'changed' },
    });

    fireEvent.click(screen.getByText('Cancel'));
    expect(onClose).not.toHaveBeenCalled();

    // "Go Back" keeps the modal open
    fireEvent.click(screen.getByText('Go Back'));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Public Seed Phrase')).toBeTruthy();

    // Confirming actually closes
    fireEvent.click(screen.getByText('Cancel'));
    fireEvent.click(screen.getByText('Yes, Close'));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('reverting an edit makes close immediate again', () => {
    const onClose = renderModal();
    const input = screen.getByLabelText('Public Seed Phrase');
    fireEvent.change(input, { target: { value: 'changed' } });
    fireEvent.change(input, { target: { value: DEFAULT_CONFIG.seedPhrase } });

    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.queryByText('Yes, Close')).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
