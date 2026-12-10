// The named stages shown during a job.
//
// These are not decoration. Each one corresponds to a real phase the worker
// reports, and the UI never advances a stage the worker has not reached. A
// progress display that invents its own timeline is worse than none, because
// it teaches people to distrust the one thing they can see.

export const ENCODE_STAGES = [
  { id: 'reading-file', label: 'Reading file' },
  { id: 'planning', label: 'Preparing metadata and layout' },
  { id: 'encoding-video', label: 'Generating frames and encoding video' },
  { id: 'finalising', label: 'Finalising video' },
];

export const DECODE_STAGES = [
  { id: 'reading-video', label: 'Reading video' },
  { id: 'reading-frames', label: 'Decoding frames' },
  { id: 'recovering-data', label: 'Recovering data and correcting errors' },
  { id: 'verifying', label: 'Verifying checksum' },
];

/**
 * Classifies each stage relative to the one currently reported.
 * @returns {'done'|'active'|'pending'}
 */
export function stageState(stages, stageId, currentId, phase) {
  if (phase === 'done') return 'done';
  const current = stages.findIndex((s) => s.id === currentId);
  const index = stages.findIndex((s) => s.id === stageId);
  if (current < 0) return 'pending';
  if (index < current) return 'done';
  if (index === current) return 'active';
  return 'pending';
}
