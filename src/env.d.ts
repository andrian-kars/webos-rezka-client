import 'react';

declare global {
  /** The app's version, put in by Vite from package.json. */
  const __APP_VERSION__: string;
}

declare module 'react' {
  // CSS variables in `style`.
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined;
  }
}
