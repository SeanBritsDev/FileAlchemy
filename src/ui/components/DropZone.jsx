// File input that accepts a drop, a click, or the keyboard.
//
// Drag-and-drop alone is an accessibility dead end: it cannot be operated by
// keyboard or by most assistive technology. This is a real <button> wrapping a
// visually hidden <input type="file">, so the pointer affordance is a bonus on
// top of a control that already works without it.

import { useCallback, useId, useRef, useState } from 'react';

export function DropZone({ title, hint, accept, onFile, disabled }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const hintId = useId();

  const handleFiles = useCallback(
    (fileList) => {
      const file = fileList?.[0];
      if (file) onFile(file);
    },
    [onFile],
  );

  const onDrop = useCallback(
    (event) => {
      event.preventDefault();
      setDragging(false);
      if (!disabled) handleFiles(event.dataTransfer?.files);
    },
    [disabled, handleFiles],
  );

  return (
    <div
      className="dropzone"
      data-dragging={dragging}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      <button
        type="button"
        className="btn btn--primary"
        disabled={disabled}
        aria-describedby={hintId}
        onClick={() => inputRef.current?.click()}
      >
        {title}
      </button>

      <p className="dropzone__hint" id={hintId}>
        {hint}
      </p>

      <input
        ref={inputRef}
        className="sr-only"
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={(e) => {
          handleFiles(e.target.files);
          // Reset so choosing the same file twice still fires a change event.
          e.target.value = '';
        }}
      />
    </div>
  );
}
