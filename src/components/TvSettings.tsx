import { type HTMLAttributes, type KeyboardEvent, type MouseEvent, useRef, useState } from 'react';
import { directionOf } from '../focus';
import { useT } from '../i18n/i18n';
import { classes } from '../lib/text';
import { AppIcon } from './AppIcon';
import { Popup } from './Popup';
import type { Option } from './TvSelect';
import { useTriggerFocus } from './useTriggerFocus';

type Value = string | number;
export type SettingRow = {
  id: string;
  label: string;
  value: Value;
  options: Option<Value>[];
  onChange: (value: Value) => void;
};

function Setting({ id, label, value, options, onChange }: SettingRow) {
  const index = options.findIndex((option) => option.value === value);
  const current = options.at(Math.max(0, index))?.label;
  const step = (by: number) => {
    const next = index + by;
    if (next >= 0 && next < options.length) onChange(options[next].value);
  };

  const press = (event: MouseEvent) => {
    // The pointer can click either arrow; OK on the remote goes through the values in a circle.
    const arrow = (event.target as HTMLElement).closest<HTMLElement>('[data-step]');
    if (arrow) step(Number(arrow.dataset.step));
    else step(index === options.length - 1 ? -index : 1);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const direction = directionOf(event.nativeEvent);
    if (direction !== 'left' && direction !== 'right') return;
    event.preventDefault();
    step(direction === 'left' ? -1 : 1);
  };

  return (
    <button
      type="button"
      className="tv-setting"
      data-setting={id}
      aria-label={`${label}: ${current}`}
      onClick={press}
      onKeyDown={onKeyDown}
    >
      <span>{label}</span>
      <span className="tv-setting-value" aria-live="polite">
        <span data-step="-1" className={classes(index <= 0 && 'unavailable')}>
          ‹
        </span>
        <strong>{current}</strong>
        <span data-step="1" className={classes(index >= options.length - 1 && 'unavailable')}>
          ›
        </span>
      </span>
    </button>
  );
}

type Props = Omit<HTMLAttributes<HTMLDivElement>, 'onToggle'> & {
  label: string;
  rows: SettingRow[];
  onToggle: (isOpen: boolean) => void;
};

/** A panel of settings beside the picture. Left and Right change the one in focus. */
export function TvSettings({ label, rows, onToggle, className, ...rest }: Props) {
  const t = useT();
  const button = useRef<HTMLButtonElement>(null);
  const [isOpen, setOpen] = useState(false);
  useTriggerFocus(button, isOpen);
  const toggle = (next: boolean) => {
    setOpen(next);
    onToggle(next);
  };

  return (
    <div className={classes('tv-settings', className)} {...rest}>
      <button
        ref={button}
        className="tv-settings-trigger"
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => {
          toggle(true);
        }}
      >
        <AppIcon name="settings" />
      </button>
      {isOpen && (
        <Popup
          label={label}
          closeLabel={t('Close')}
          className="tv-settings-backdrop"
          onClose={() => {
            toggle(false);
          }}
        >
          <div className="tv-select-options" data-focus="list">
            {rows.map((row) => (
              <Setting key={row.id} {...row} />
            ))}
          </div>
        </Popup>
      )}
    </div>
  );
}
