import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

/**
 * The mark: the app icon (public/icons/icon.svg), a cream roof line over a
 * woven nest on a clay tile. Fixed colours, like the icon, so it reads the
 * same in both themes; redraw both together.
 */
export function BrandMark({ size = 28 }: { size?: number }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden focusable="false">
      <rect width="512" height="512" rx="112" fill="#B04A2A" />
      <g transform="translate(0 -10)" fill="none" strokeLinecap="round">
        <polyline points="132,252 256,144 380,252" stroke="#FFFDF8" strokeWidth="40" strokeLinejoin="round" />
        <path d="M120,292 Q256,306 392,292 Q380,404 256,408 Q132,404 120,292 Z" fill="#FFFDF8" />
        <path d="M156,326 Q256,344 356,326" stroke="#B04A2A" strokeWidth="12" />
        <path d="M176,362 Q256,378 336,362" stroke="#B04A2A" strokeWidth="12" />
      </g>
    </svg>
  );
}

export function Brand(): JSX.Element {
  const { t } = useTranslation();
  return (
    <Link
      to="/"
      aria-label={t('nav.home')}
      style={{
        display: 'inline-flex',
        gap: 10,
        alignItems: 'center',
        padding: '0 12px',
        color: 'var(--ink)',
        fontFamily: 'var(--serif)',
        fontSize: 30,
        fontWeight: 600,
        letterSpacing: '-0.01em',
        textDecoration: 'none',
      }}
    >
      <BrandMark />
      {/* The product's name: not translated. */}
      Nestead
    </Link>
  );
}
