import type { ButtonHTMLAttributes } from 'react';
import { AppIcon, type IconName } from '../../components/AppIcon';
import { classes } from '../../lib/text';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: IconName;
  label: string;
  /** Shown under the pointer or the focus, where it says more than the label. */
  tooltip?: string;
};

/** A button of the player: an icon, with its name when the focus stays on it. */
export function IconButton({ icon, label, tooltip = label, className, ...rest }: Props) {
  return (
    <button
      type="button"
      className={classes('player-icon-button', className)}
      aria-label={label}
      data-player-tooltip={tooltip}
      {...rest}
    >
      <AppIcon name={icon} />
    </button>
  );
}
