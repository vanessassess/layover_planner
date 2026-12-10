'use client';
/* Small building blocks, same markup and class names as the prototype so its CSS applies unchanged. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ICONS } from './art';

export function Icon({ name, className = '' }: { name: string; className?: string }) {
  return (
    <svg
      className={`ic ${className}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      dangerouslySetInnerHTML={{ __html: ICONS[name] ?? '' }}
    />
  );
}

/** trusted, build-time SVG strings from art.ts */
export const Art = ({ svg, className }: { svg: string; className?: string }) => (
  <span className={className} style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: svg }} />
);

export function Head({ title, sub }: { title: string; sub?: ReactNode }) {
  return (
    <>
      <h2 className="title">{title}</h2>
      {sub ? <p className="sub">{sub}</p> : <div style={{ height: 16 }} />}
    </>
  );
}

/** the main button of a screen. While something is missing it looks disabled but still answers a tap: the reason
    then shows for a few seconds under the button (and as a tooltip on hover), instead of sitting there all the time. */
export function Cta({ label, onClick, disabled, hint }: { label: string; onClick: () => void; disabled?: boolean; hint?: string }) {
  const [why, setWhy] = useState(false);
  useEffect(() => {
    if (!why) return;
    const t = setTimeout(() => setWhy(false), 3500);
    return () => clearTimeout(t);
  }, [why]);
  return (
    <>
      <div className="actions">
        <button className="btn primary" aria-disabled={disabled || undefined} title={disabled ? hint : undefined}
          onClick={() => (disabled ? setWhy(!!hint) : onClick())}>
          {label}
        </button>
      </div>
      {disabled && why && hint ? <p className="hint gate-hint" role="status">{hint}</p> : null}
    </>
  );
}

const LABEL_ICONS: Record<string, string> = { bags: 'tag', carry: 'suitcase', access: 'access', budget: 'euro', transport: 'route' };

export function Seg<T extends string>({
  id, label, value, options, onChange, children,
}: {
  id: string; label: string; value: T | null; options: [T, string, string?, string?][]; onChange: (v: T) => void; children?: ReactNode;
}) {
  return (
    <div className="field">
      <span className="lab lab-ic" id={`l_${id}`}>
        {LABEL_ICONS[id] ? <Icon name={LABEL_ICONS[id]} /> : null}
        {label}
      </span>
      <div className={`seg ${options.length === 4 ? 'four' : ''}`} role="group" aria-labelledby={`l_${id}`}>
        {options.map(([v, t, ic, sub]) => (
          <button type="button" key={v} className={ic ? 'withic' : ''} aria-pressed={value === v} onClick={() => onChange(v)}>
            {ic ? <Icon name={ic} /> : null}
            <span className="st-t">{t}</span>
            {sub ? <span className="st-s">{sub}</span> : null}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}

export function Chips<T extends string>({ list, value, onToggle }: { list: [T, string, string][]; value: T[]; onToggle: (v: T) => void }) {
  return (
    <div className="chips" role="group">
      {list.map(([v, t, ic]) => (
        <button type="button" key={v} className="chip" aria-pressed={value.includes(v)} onClick={() => onToggle(v)}>
          <Icon name={ic} />
          {t}
        </button>
      ))}
    </div>
  );
}

export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="itip">
      <summary aria-label={label} title={label}>
        <Icon name="info" />
        <span>{label}</span>
      </summary>
      <div>{children}</div>
    </details>
  );
}

/** split-flap style boarding time, "?" when not confirmed by the airline */
export function BoardTile({ time, estimated }: { time: string; estimated?: boolean }) {
  return (
    <span className={`board ${estimated ? 'est' : ''}`} aria-label={estimated ? `about ${time}, estimated` : time}>
      <span>{time[0]}</span>
      <span>{time[1]}</span>
      <i>:</i>
      <span>{time[3]}</span>
      <span>{time[4]}</span>
      {estimated ? (
        <b className="est-q" title="Estimated: the airline has not published the boarding time yet">?</b>
      ) : null}
    </span>
  );
}

export const Dots = ({ n }: { n: number }) => (
  <span className="dots" aria-label={`${n} of 5`}>
    {[1, 2, 3, 4, 5].map((i) => (
      <i key={i} className={i <= n ? 'on' : ''} />
    ))}
  </span>
);

export { gd, gq } from './maps';

export const MapLink = ({ url, label = 'Open in Google Maps' }: { url: string; label?: string }) => (
  <a className="maplink" href={url} target="_blank" rel="noopener">
    <Icon name="pin" />
    {label}
  </a>
);

/** bottom sheet dialog, closes on Escape and on a click outside */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('input,button')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  // rendered into <body>: inside the animated screen a fixed backdrop only greyed out part of the page
  return createPortal(
    <div className="modal" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" ref={ref}>
        <h3 id="sheet-title">{title}</h3>
        {children}
      </div>
    </div>,
    document.body,
  );
}
