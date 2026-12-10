// FILE → VIDEO.
//
// There is no mode selection. Every encode uses ENCODE_PROFILE_KEY, the most
// survivable profile the codec has — see the note on that constant for why.
// The user's only decision is which file.
//
// What the interface does still owe them is the consequence of that choice
// made on their behalf: the safest profile is also the least dense, so a file
// of any size becomes a long video and a long wait. That is stated before
// encoding starts, not discovered afterwards.

import { useCallback, useEffect, useMemo, useState } from 'react';

import { ENCODE_PROFILE_KEY, getProfile } from '../../core/constants.js';
import { computeLayout } from '../../core/frames/layout.js';
import { ENCODE_STAGES } from '../../app/stages.js';
import { useCodecJob } from '../../app/useCodecJob.js';
import {
  formatBytes,
  formatDuration,
  formatCount,
  estimateVideoBytes,
  projectEncode,
  shortHash,
} from '../../app/format.js';
import { DropZone } from './DropZone.jsx';
import { Progress } from './Progress.jsx';
import { DataList, Notice } from './Primitives.jsx';

const PROFILE = getProfile(ENCODE_PROFILE_KEY);
const LAYOUT = computeLayout(PROFILE);

/** Above this, the encode is long enough that it deserves a warning first. */
const LONG_JOB_FRAMES = 20_000;

export function EncodePanel({ supported }) {
  const [file, setFile] = useState(null);
  const [downloadUrl, setDownloadUrl] = useState(null);
  const { state, run, cancel, reset } = useCodecJob();

  // Object URLs leak if not revoked; one per encode adds up fast.
  useEffect(() => {
    if (state.result?.blob) {
      const url = URL.createObjectURL(state.result.blob);
      setDownloadUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setDownloadUrl(null);
    return undefined;
  }, [state.result]);

  const projection = useMemo(
    () => (file ? projectEncode(LAYOUT, PROFILE, file.size) : null),
    [file],
  );

  const start = useCallback(async () => {
    if (!file) return;
    const buffer = await file.arrayBuffer();
    run(
      { type: 'encode', buffer, name: file.name, mime: file.type, profileKey: ENCODE_PROFILE_KEY },
      [buffer],
    );
  }, [file, run]);

  const clear = useCallback(() => {
    reset();
    setFile(null);
  }, [reset]);

  const busy = state.phase === 'running';
  const result = state.phase === 'done' ? state.result : null;
  const estimate = state.plan ? estimateVideoBytes(state.plan) : null;

  if (!supported) {
    return (
      <Notice title="This browser cannot encode video">
        File Alchemy needs WebCodecs, available in recent Chrome, Edge and Opera.
      </Notice>
    );
  }

  if (!file) {
    return (
      <DropZone
        title="Choose a file"
        hint="Or drop one here. Any type — it is read as raw bytes, never interpreted."
        onFile={(picked) => {
          reset();
          setFile(picked);
        }}
      />
    );
  }

  return (
    <div className="card">
      <div className="card__header">
        <div>
          <p className="card__title" style={{ wordBreak: 'break-all' }}>
            {file.name}
          </p>
          <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>
            {formatBytes(file.size)}
            {file.type ? ` · ${file.type}` : ''}
          </p>
        </div>
        {!busy ? (
          <button type="button" className="btn btn--ghost" onClick={clear}>
            Change
          </button>
        ) : null}
      </div>

      {state.phase === 'idle' ? (
        <>
          <DataList
            items={[
              { key: 'Video length', value: formatDuration(projection.videoSeconds) },
              { key: 'Frames', value: formatCount(projection.totalFrames) },
              { key: 'Time to encode', value: `≈ ${formatDuration(projection.encodeSeconds)}` },
            ]}
          />

          {projection.totalFrames > LONG_JOB_FRAMES ? (
            <div style={{ marginTop: 'var(--space-4)' }}>
              <Notice status="RECOVERED_WITH_ERRORS" title="This will take a while">
                File Alchemy always uses its most recoverable settings, which carry very little
                data per frame. A file this size makes a long video and a long encode. Keep this
                tab open until it finishes.
              </Notice>
            </div>
          ) : null}

          <div className="row" style={{ marginTop: 'var(--space-5)' }}>
            <button type="button" className="btn btn--primary" onClick={start}>
              Convert to video
            </button>
          </div>
        </>
      ) : null}

      {busy ? (
        <>
          <Progress stages={ENCODE_STAGES} state={state} onCancel={cancel} />
          {state.plan ? (
            <div style={{ marginTop: 'var(--space-5)' }}>
              <DataList
                items={[
                  { key: 'Frames', value: formatCount(state.plan.totalFrames) },
                  { key: 'Video length', value: formatDuration(state.plan.durationSeconds) },
                  estimate ? { key: 'Estimated size', value: `≈ ${formatBytes(estimate)}` } : null,
                ]}
              />
            </div>
          ) : null}
        </>
      ) : null}

      {state.phase === 'cancelled' ? (
        <p className="muted">Cancelled. Nothing was written.</p>
      ) : null}

      {state.phase === 'error' ? (
        <Notice title="Could not create the video" detail={state.error?.detail} role="alert">
          {state.error?.message}
        </Notice>
      ) : null}

      {result ? (
        <div className="result">
          <DataList
            items={[
              { key: 'Original', value: formatBytes(result.sourceBytes) },
              { key: 'Video', value: formatBytes(result.videoBytes) },
              { key: 'Video length', value: formatDuration(result.durationSeconds) },
              { key: 'Frames', value: formatCount(result.frameCount) },
              { key: 'SHA-256', value: shortHash(result.sha256), title: result.sha256 },
            ]}
          />

          <div className="row" style={{ flexWrap: 'wrap' }}>
            <a
              className="btn btn--primary"
              href={downloadUrl ?? '#'}
              download={result.suggestedName}
            >
              Download video
            </a>
            <button type="button" className="btn" onClick={clear}>
              Convert another
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
