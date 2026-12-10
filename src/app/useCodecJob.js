// React's view of the codec worker.
//
// One worker instance per hook, torn down on unmount — a leaked worker holding
// a half-encoded video keeps hundreds of megabytes alive.

import { useCallback, useEffect, useRef, useState } from 'react';

/** @typedef {'idle'|'running'|'done'|'error'|'cancelled'} JobPhase */

const initialState = {
  phase: /** @type {JobPhase} */ ('idle'),
  stage: null,
  frame: 0,
  total: 0,
  decoded: 0,
  plan: null,
  result: null,
  error: null,
};

export function useCodecJob() {
  const workerRef = useRef(null);
  const jobIdRef = useRef(0);
  const [state, setState] = useState(initialState);

  const ensureWorker = useCallback(() => {
    if (!workerRef.current) {
      workerRef.current = new Worker(new URL('../workers/codec.worker.js', import.meta.url), {
        type: 'module',
      });
    }
    return workerRef.current;
  }, []);

  useEffect(
    () => () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    },
    [],
  );

  const run = useCallback(
    (message, transfer = []) => {
      const worker = ensureWorker();
      const id = ++jobIdRef.current;

      setState({ ...initialState, phase: 'running' });

      worker.onmessage = (event) => {
        const data = event.data;
        // Ignore anything from a job the user has already moved on from.
        if (data.id !== jobIdRef.current) return;

        if (data.type === 'progress') {
          setState((prev) => ({
            ...prev,
            stage: data.stage ?? prev.stage,
            frame: data.frame ?? prev.frame,
            total: data.total ?? prev.total,
            decoded: data.decoded ?? prev.decoded,
            plan: data.plan ?? prev.plan,
          }));
        } else if (data.type === 'result') {
          setState((prev) => ({ ...prev, phase: 'done', result: data.result }));
        } else if (data.type === 'error') {
          setState((prev) => ({
            ...prev,
            phase: data.error.code === 'CANCELLED' ? 'cancelled' : 'error',
            error: data.error,
          }));
        }
      };

      worker.postMessage({ ...message, id }, transfer);
      return id;
    },
    [ensureWorker],
  );

  const cancel = useCallback(() => {
    workerRef.current?.postMessage({ id: jobIdRef.current, type: 'cancel' });
    setState((prev) => ({ ...prev, phase: 'cancelled' }));
  }, []);

  const reset = useCallback(() => {
    // Bump the id so late messages from the previous job are discarded.
    jobIdRef.current++;
    setState(initialState);
  }, []);

  return { state, run, cancel, reset };
}
