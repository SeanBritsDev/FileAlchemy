// Progress display.
//
// Two rules, both non-negotiable:
//   1. The bar reflects real frames processed against a real total. Where no
//      total exists yet, the bar is explicitly indeterminate rather than
//      pretending to a percentage.
//   2. Stage state comes from what the worker last reported. Nothing here
//      advances on a timer.

import { stageState } from '../../app/stages.js';
import { formatCount } from '../../app/format.js';

export function Progress({ stages, state, onCancel }) {
  const { stage, frame, total, phase, decoded } = state;
  const determinate = total > 1;
  const fraction = determinate ? Math.min(1, frame / total) : 0;
  const label = stages.find((s) => s.id === stage)?.label ?? 'Working';

  return (
    <div className="progress">
      <div className="progress__head">
        <span>{label}</span>
        <span className="mono muted">
          {determinate ? `${formatCount(frame)} / ${formatCount(total)}` : ''}
        </span>
      </div>

      <div
        className="progress__bar"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={determinate ? 100 : undefined}
        aria-valuenow={determinate ? Math.round(fraction * 100) : undefined}
      >
        <div
          className={determinate ? 'progress__fill' : 'progress__fill progress__fill--indeterminate'}
          style={determinate ? { width: `${fraction * 100}%` } : undefined}
        />
      </div>

      {/* Announced politely so a screen reader hears milestones without being
          flooded by every frame. */}
      <p className="sr-only" aria-live="polite">
        {label}
        {determinate ? `, ${Math.round(fraction * 100)} percent` : ''}
      </p>

      <ol className="stages">
        {stages.map((s) => {
          const st = stageState(stages, s.id, stage, phase);
          return (
            <li className="stage" key={s.id} data-state={st}>
              <span className="stage__dot" aria-hidden="true" />
              <span>{s.label}</span>
              <span className="stage__detail">
                {st === 'active' && decoded > 0 ? `${formatCount(decoded)} recovered` : ''}
              </span>
            </li>
          );
        })}
      </ol>

      {onCancel ? (
        <div>
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        </div>
      ) : null}
    </div>
  );
}
