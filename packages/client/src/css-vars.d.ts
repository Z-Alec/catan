import 'react';

declare module 'react' {
  interface CSSProperties {
    '--player'?: string;
    '--card'?: string;
    '--pct'?: string;
    '--me'?: string;
    '--track'?: string;
  }
}
