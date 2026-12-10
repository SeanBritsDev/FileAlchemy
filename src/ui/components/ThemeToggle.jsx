// Light / dark / system control.
//
// A three-way segmented control rather than a two-state switch, because
// "follow my system" is a genuine preference and collapsing it into a binary
// silently overrides what someone already told their OS.
//
// Implemented as a radiogroup with roving tabIndex: one tab stop, arrow keys
// to move between options — the pattern people expect from a segmented control.

import { useCallback, useRef } from 'react';

const OPTIONS = [
  {
    value: 'light',
    label: 'Light',
    icon: (
      <>
        <circle cx="8" cy="8" r="3.25" />
        <path d="M8 1v1.75M8 13.25V15M15 8h-1.75M2.75 8H1M12.95 3.05l-1.24 1.24M4.29 11.71l-1.24 1.24M12.95 12.95l-1.24-1.24M4.29 4.29 3.05 3.05" />
      </>
    ),
  },
  {
    value: 'dark',
    label: 'Dark',
    icon: <path d="M13.5 9.7A5.8 5.8 0 0 1 6.3 2.5a5.8 5.8 0 1 0 7.2 7.2Z" />,
  },
  {
    value: 'system',
    label: 'System',
    icon: (
      <>
        <rect x="1.75" y="2.75" width="12.5" height="8.5" rx="1.25" />
        <path d="M5.5 14h5" />
      </>
    ),
  },
];

export function ThemeToggle({ value, resolved, onChange }) {
  const groupRef = useRef(null);

  const onKeyDown = useCallback(
    (event) => {
      if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
      event.preventDefault();
      const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
      const index = OPTIONS.findIndex((o) => o.value === value);
      const next = OPTIONS[(index + (forward ? 1 : -1) + OPTIONS.length) % OPTIONS.length];
      onChange(next.value);
      groupRef.current?.querySelector(`[data-value="${next.value}"]`)?.focus();
    },
    [onChange, value],
  );

  return (
    <div
      className="theme-toggle"
      role="radiogroup"
      aria-label="Colour theme"
      ref={groupRef}
      onKeyDown={onKeyDown}
    >
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          data-value={option.value}
          aria-checked={value === option.value}
          tabIndex={value === option.value ? 0 : -1}
          className="theme-toggle__option"
          onClick={() => onChange(option.value)}
          title={
            option.value === 'system'
              ? `Follow system (currently ${resolved})`
              : `${option.label} theme`
          }
        >
          <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <g fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
              {option.icon}
            </g>
          </svg>
          <span className="sr-only">
            {option.value === 'system' ? `Follow system theme, currently ${resolved}` : `${option.label} theme`}
          </span>
        </button>
      ))}
    </div>
  );
}
