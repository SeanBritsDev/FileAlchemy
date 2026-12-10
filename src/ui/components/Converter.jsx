// The tool itself: direction switch plus the matching panel.
//
// Lives in the hero rather than behind a call-to-action. Someone who lands
// here can drop a file without navigating anywhere first, which is the whole
// point of the product being a single task.

import { useCallback, useEffect, useRef, useState } from 'react';

import { EncodePanel } from './EncodePanel.jsx';
import { DecodePanel } from './DecodePanel.jsx';
import { isEncodingSupported } from '../../video/mp4Encoder.js';
import { isDecodingSupported } from '../../video/mp4Decoder.js';

const DIRECTIONS = [
  { id: 'encode', label: 'File → Video', hint: 'Turn a file into a video' },
  { id: 'decode', label: 'Video → File', hint: 'Recover a file from a video' },
];

export function Converter() {
  const [direction, setDirection] = useState('encode');
  const groupRef = useRef(null);

  // Capability detection runs on the client after mount; at module scope it
  // would break any future server-rendered build.
  const [support, setSupport] = useState({ encode: true, decode: true });
  useEffect(() => {
    setSupport({ encode: isEncodingSupported(), decode: isDecodingSupported() });
  }, []);

  const onKeyDown = useCallback(
    (event) => {
      if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
      event.preventDefault();
      const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
      const index = DIRECTIONS.findIndex((d) => d.id === direction);
      const next = DIRECTIONS[(index + (forward ? 1 : -1) + DIRECTIONS.length) % DIRECTIONS.length];
      setDirection(next.id);
      groupRef.current?.querySelector(`[data-id="${next.id}"]`)?.focus();
    },
    [direction],
  );

  return (
    <div className="converter">
      <div className="converter__head">
        <div
          className="switch"
          role="radiogroup"
          aria-label="Conversion direction"
          ref={groupRef}
          onKeyDown={onKeyDown}
        >
          {DIRECTIONS.map((d) => (
            <button
              key={d.id}
              type="button"
              role="radio"
              data-id={d.id}
              aria-checked={direction === d.id}
              tabIndex={direction === d.id ? 0 : -1}
              className="switch__option"
              onClick={() => setDirection(d.id)}
            >
              {d.label}
            </button>
          ))}
        </div>
        <p className="converter__hint">{DIRECTIONS.find((d) => d.id === direction).hint}</p>
      </div>

      <div className="converter__body">
        {direction === 'encode' ? (
          <EncodePanel supported={support.encode} />
        ) : (
          <DecodePanel supported={support.decode} />
        )}
      </div>

      <p className="converter__foot">
        <LockIcon />
        Processed entirely in your browser. Nothing is uploaded.
      </p>
    </div>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
        <rect x="3.25" y="7" width="9.5" height="6.75" rx="1.5" />
        <path d="M5.75 7V5.25a2.25 2.25 0 0 1 4.5 0V7" />
      </g>
    </svg>
  );
}
