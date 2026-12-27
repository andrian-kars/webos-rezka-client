import { type KeyboardEvent, type ReactNode, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { focusFirst } from '../focus';
import { useT } from '../i18n/i18n';
import { classes } from '../lib/text';
import { registerPopup } from './popups';

type Props = {
  label: string;
  closeLabel?: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
};

/** A window over everything else. It has the remote to itself until it is closed. */
export function Popup({ label, closeLabel, className, onClose, children }: Props) {
  const t = useT();
  const dialog = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    focusFirst(dialog.current?.querySelector('.tv-select-options') ?? undefined);
    document.activeElement?.scrollIntoView({ block: 'nearest' });
    return registerPopup(() => {
      close.current();
    });
  }, []);

  const keepTabInside = (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    event.preventDefault();
    const buttons = Array.from(
      dialog.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
    );
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = index + (event.shiftKey ? -1 : 1) + buttons.length;
    buttons[next % buttons.length]?.focus();
  };

  return createPortal(
    <div
      className={classes('modal-backdrop tv-select-backdrop', className)}
      data-focus-scope
      onKeyDown={keepTabInside}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialog}
        className="dialog tv-select-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        <header>
          <h2>{label}</h2>
          <button type="button" aria-label={closeLabel ?? t('Close')} onClick={onClose}>
            ×
          </button>
        </header>
        {children}
      </section>
    </div>,
    document.body,
  );
}
