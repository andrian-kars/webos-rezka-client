import { type HTMLAttributes, type ReactNode, useId, useRef, useState } from 'react';
import { useT } from '../i18n/i18n';
import { classes } from '../lib/text';
import { Popup } from './Popup';
import { useTriggerFocus } from './useTriggerFocus';

export type Option<T> = { value: T; label: string };

type Props<T> = Omit<HTMLAttributes<HTMLDivElement>, 'onChange'> & {
  label: string;
  value: T;
  options: Option<T>[];
  isDisabled?: boolean;
  onChange: (value: T) => void;
  /** Shown on the button instead of the chosen option. */
  trigger?: ReactNode;
};

/** A choice from a list. The browser's own select cannot be used well with a remote. */
export function TvSelect<T extends string | number>({
  label,
  value,
  options,
  isDisabled = false,
  onChange,
  trigger,
  className,
  ...rest
}: Props<T>) {
  const t = useT();
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const [isOpen, setOpen] = useState(false);
  const isUnavailable = isDisabled || !options.length;
  useTriggerFocus(button, isOpen, isUnavailable);
  const selected = options.find((option) => option.value === value);
  const placeholder = options.length ? 'Choose an option' : 'No options available';
  const close = () => {
    setOpen(false);
  };

  return (
    <div className={classes('tv-select', className)} {...rest}>
      {!trigger && <span className="tv-select-label">{label}</span>}
      <button
        ref={button}
        className="tv-select-trigger"
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={`${id}-options`}
        data-value={String(value)}
        disabled={isUnavailable}
        onClick={() => {
          setOpen(true);
        }}
      >
        {trigger ?? <span>{selected?.label ?? t(placeholder)}</span>}
      </button>
      {isOpen && (
        <Popup label={label} closeLabel={t('Close selection: {label}', { label })} onClose={close}>
          <div
            id={`${id}-options`}
            className="tv-select-options"
            data-focus="list"
            role="listbox"
            aria-label={label}
          >
            {options.map((option) => {
              const isSelected = option.value === value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-label={option.label}
                  aria-selected={isSelected}
                  data-value={String(option.value)}
                  data-autofocus={isSelected || undefined}
                  onClick={() => {
                    close();
                    onChange(option.value);
                  }}
                >
                  <span>{option.label}</span>
                  {isSelected && <span aria-hidden="true">✓</span>}
                </button>
              );
            })}
          </div>
        </Popup>
      )}
    </div>
  );
}
