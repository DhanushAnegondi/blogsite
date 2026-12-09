// DOM side of the icons: Motion `animate` on transform and opacity (AD-7, AD-19), the one site curve (INV-3).
// Transform and opacity are accelerated, so each animation is a real Web Animation (`getAnimations()` shows it).
// Every run ends by writing its final pose to the element's style and releasing the stage, so a run that is cut
// short (another icon claims the stage, or the pointer leaves mid-nudge) leaves the glyph at a true pose.
// `motion/mini`, not `motion`: the full `animate` keeps one motion value per element, so a second animate() on the glyph
// stops the first, samples its mid-flight pose and renders it a frame later, over the final pose end() already wrote (issue 136).
// The mini `animate` is a plain Web Animation with no motion value: cancel() writes nothing, end() has the last word.
import { animate } from 'motion/mini';
import { EASE } from '../../../motion/tokens';
import { prefersReducedMotion } from '../../../motion/reduced';
import { NUDGE_MS, PULSE_MS, type IconSpec, type Pose } from './poses';

// At most one icon animates at a time (EXPERIENCE.md "Animated icons", cognitive load). A new animation claims the
// stage; the previous holder is told to stop and snap to its final pose, so two Tab stops in a row never overlap.
let holder: (() => void) | null = null;

/** Claim the stage with a `stop` that ends your animation at its final pose. Returns a release for when it finishes. */
export function claimStage(stop: () => void): () => void {
  const previous = holder;
  holder = stop;
  if (previous && previous !== stop) previous();
  return () => {
    if (holder === stop) holder = null;
  };
}

// Rest pose of the nudge group. Never the keyword `none`: Motion resolves a `none` target from a matrix to a zero matrix.
const REST = 'translate(0px, 0px)';

export interface IconMotion {
  /** Pointer or focus-visible arrived: nudge. */
  enter(): void;
  /** Pointer and focus left: back to rest. */
  leave(): void;
  /** The icon's state changed: toggle the parts. Under reduced motion the final pose is already painted. */
  setState(next: string): void;
  /** A stateless icon was activated: scale pulse. */
  press(): void;
  /** Stop everything and snap to the final pose (unmount). */
  dispose(): void;
}

interface Job {
  el: SVGElement | HTMLElement;
  keyframes: Pose[]; // first is the start, last is the final pose
}

const toProps = (keyframes: Pose[]) => {
  const props: Record<string, (string | number)[]> = {};
  for (const key of ['transform', 'opacity'] as const) {
    const values = keyframes.map((k) => k[key]);
    if (values.every((v) => v !== undefined)) props[key] = values as (string | number)[];
  }
  return props;
};

export function createIconMotion(svg: SVGSVGElement, spec: IconSpec, initial: string): IconMotion {
  const nudgeEl = svg.querySelector<SVGElement>('[data-part="nudge"]')!;
  const partEl = (name: string) => svg.querySelector<SVGElement>(`[data-part="${name}"]`);
  let state = initial;
  let hot = false;
  let stopRun: (() => void) | null = null;
  let toggleRun: (() => void) | null = null; // the run that is a state toggle, while it is the live one

  const current = (el: Element): Pose => {
    const cs = getComputedStyle(el);
    return { transform: cs.transform === 'none' ? REST : cs.transform, opacity: Number(cs.opacity) };
  };

  function run(jobs: Job[], ms: number) {
    const controls = jobs.map(({ el, keyframes }) => animate(el, toProps(keyframes), { duration: ms / 1000, ease: EASE }));
    let release = () => {};
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      controls.forEach((c) => c.cancel());
      for (const { el, keyframes } of jobs) {
        const final = keyframes[keyframes.length - 1];
        if (final.transform !== undefined) (el as SVGElement).style.transform = final.transform;
        if (final.opacity !== undefined) (el as SVGElement).style.opacity = String(final.opacity);
      }
      release();
      if (stopRun === end) stopRun = null;
    };
    release = claimStage(end);
    stopRun = end;
    Promise.all(controls.map((c) => c.finished)).then(end, end);
  }

  const nudgeTo = (transform: string): Job => ({ el: nudgeEl, keyframes: [current(nudgeEl), { transform }] });

  return {
    enter() {
      if (hot) return;
      hot = true;
      if (!prefersReducedMotion()) run([nudgeTo(spec.nudge(state))], NUDGE_MS);
    },
    leave() {
      if (!hot) return;
      hot = false;
      if (prefersReducedMotion()) {
        // Reduced motion was switched on mid-hover: end any run and drop the nudge at once.
        stopRun?.();
        nudgeEl.style.transform = REST;
      } else run([nudgeTo(REST)], NUDGE_MS);
    },
    setState(next) {
      if (next === state) return;
      const prev = state;
      state = next;
      if (prefersReducedMotion()) {
        stopRun?.(); // React already painted the new pose; a late end() must not overwrite it
        return;
      }
      const jobs: Job[] = [];
      for (const [name, poses] of Object.entries(spec.parts)) {
        const el = partEl(name);
        // A toggle caught mid-flight starts from where the glyph is; otherwise from the pose it just left.
        if (el && poses[prev] && poses[next]) jobs.push({ el, keyframes: [toggleRun && toggleRun === stopRun ? current(el) : poses[prev], poses[next]] });
      }
      if (hot) jobs.push(nudgeTo(spec.nudge(next)));
      if (jobs.length) {
        run(jobs, spec.toggleMs);
        toggleRun = stopRun;
      }
    },
    press() {
      if (prefersReducedMotion()) return;
      run([{ el: nudgeEl, keyframes: [current(nudgeEl), { transform: 'scale(0.9)' }, { transform: hot ? spec.nudge(state) : REST }] }], PULSE_MS);
    },
    dispose() {
      stopRun?.();
    },
  };
}
