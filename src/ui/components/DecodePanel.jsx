// VIDEO → FILE.
//
// The constraint shaping this panel: a partially recovered file must never be
// presented the way a verified one is. Same data, deliberately different
// label, colour and download affordance.

import { useCallback, useEffect, useState } from 'react';

import { DECODE_STAGES } from '../../app/stages.js';
import { useCodecJob } from '../../app/useCodecJob.js';
import { formatBytes, formatCount, formatPercent, shortHash } from '../../app/format.js';
import { DropZone } from './DropZone.jsx';
import { Progress } from './Progress.jsx';
import { DataList, Notice } from './Primitives.jsx';

const FAILURE_COPY = {
  NO_STREAM: {
    title: 'No File Alchemy data found',
    body: 'The video decoded, but none of its frames contain a File Alchemy stream. If a platform re-encoded it, the data may have been destroyed — resilient modes survive that far better.',
  },
  NO_METADATA: {
    title: 'Found data, but not its description',
    body: 'Payload frames were recovered, but every header frame was lost. Those carry the filename, size and checksum, and without one the payload cannot be reassembled. The uncut original video may contain one.',
  },
  NO_PAYLOAD: {
    title: 'Found the description, but no data',
    body: 'The stream was identified but none of its payload frames survived.',
  },
};

const STATUS_COPY = {
  VERIFIED: {
    title: 'Verified',
    body: 'Every byte was recovered and the checksum matches. This file is identical to the one that was encoded.',
  },
  RECOVERED_WITH_ERRORS: {
    title: 'Recovered with errors',
    body: 'Some of the file came back, but it does not match the original. Treat the download as a salvage attempt, not the original file.',
  },
};

export function DecodePanel({ supported }) {
  const [file, setFile] = useState(null);
  const [downloadUrl, setDownloadUrl] = useState(null);
  const { state, run, cancel, reset } = useCodecJob();

  useEffect(() => {
    if (state.result?.blob) {
      const url = URL.createObjectURL(state.result.blob);
      setDownloadUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setDownloadUrl(null);
    return undefined;
  }, [state.result]);

  const start = useCallback(
    async (picked) => {
      reset();
      setFile(picked);
      const buffer = await picked.arrayBuffer();
      run({ type: 'decode', buffer }, [buffer]);
    },
    [reset, run],
  );

  const clear = useCallback(() => {
    reset();
    setFile(null);
  }, [reset]);

  const busy = state.phase === 'running';
  const result = state.phase === 'done' ? state.result : null;
  const failed = result?.status === 'FAILED';
  const copy = failed
    ? FAILURE_COPY[result.reason] ?? FAILURE_COPY.NO_STREAM
    : result
      ? STATUS_COPY[result.status]
      : null;

  if (!supported) {
    return (
      <Notice title="This browser cannot decode video frames">
        File Alchemy needs WebCodecs, available in recent Chrome, Edge and Opera.
      </Notice>
    );
  }

  if (!file) {
    return (
      <DropZone
        title="Choose a video"
        hint="Or drop one here. File Alchemy looks for its own data inside the frames."
        accept="video/mp4,video/*"
        onFile={start}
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
          </p>
        </div>
        {!busy ? (
          <button type="button" className="btn btn--ghost" onClick={clear}>
            Change
          </button>
        ) : null}
      </div>

      {busy ? <Progress stages={DECODE_STAGES} state={state} onCancel={cancel} /> : null}

      {state.phase === 'cancelled' ? <p className="muted">Cancelled.</p> : null}

      {state.phase === 'error' ? (
        <Notice title="Could not read that video" detail={state.error?.detail} role="alert">
          {state.error?.message}
        </Notice>
      ) : null}

      {result ? (
        <div className="result">
          <Notice status={result.status} title={copy.title}>
            {copy.body}
          </Notice>

          {result.meta ? (
            <DataList
              items={[
                { key: 'Name', value: result.filename },
                { key: 'Type', value: result.meta.mime || 'unknown' },
                { key: 'Size', value: formatBytes(result.meta.size) },
                {
                  key: 'Recovered',
                  value: `${formatBytes(result.bytesRecovered)} (${formatPercent(
                    result.bytesRecovered / Math.max(1, result.meta.size),
                    1,
                  )})`,
                },
                result.bytesMissing > 0
                  ? { key: 'Missing', value: formatBytes(result.bytesMissing) }
                  : null,
                { key: 'Checksum', value: result.hashMatch ? 'match' : 'no match' },
                {
                  key: 'SHA-256',
                  value: shortHash(result.meta.sha256),
                  title: result.meta.sha256,
                },
                { key: 'Mode', value: result.profile ?? '—' },
                {
                  key: 'Frames used',
                  value: `${formatCount(result.stats.framesDecoded)} of ${formatCount(
                    result.stats.framesSeen,
                  )}`,
                },
                { key: 'Symbols corrected', value: formatCount(result.stats.symbolsCorrected) },
                { key: 'Read confidence', value: formatPercent(result.stats.meanConfidence, 1) },
              ]}
            />
          ) : null}

          {result.missingRanges?.length ? (
            <details className="details">
              <summary>
                {formatCount(result.missingRanges.length)} gap
                {result.missingRanges.length === 1 ? '' : 's'} in the recovered data
              </summary>
              <pre>
                {result.missingRanges
                  .map(([a, b]) => `bytes ${a.toLocaleString()} – ${b.toLocaleString()}`)
                  .join('\n')}
              </pre>
            </details>
          ) : null}

          <div className="row" style={{ flexWrap: 'wrap' }}>
            {result.blob ? (
              <a
                className={result.hashMatch ? 'btn btn--primary' : 'btn'}
                href={downloadUrl ?? '#'}
                download={result.filename}
              >
                {result.hashMatch ? 'Download file' : 'Download anyway (damaged)'}
              </a>
            ) : null}
            <button type="button" className="btn" onClick={clear}>
              Decode another
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
