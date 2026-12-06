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
