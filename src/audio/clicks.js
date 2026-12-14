// The sample is shorter than one slot. Serialize bursts from batched gesture
// events, and discard stale backlog rather than ticking after the hand lifts.
export function clickTrain(play) {
  let timer, queued = 0, closed = false;
  function drain() {
    timer = null;
    if (!queued || closed) return;
    queued--;
    play();
    timer = setTimeout(drain, 16);
  }
  return {
    step(count) {
      if (closed || !count) return;
      queued = Math.min(10, queued + Math.abs(count));
      if (timer == null) drain();
    },
    close() {
      closed = true;
      clearTimeout(timer);
    },
  };
}

export function adjustmentSteps(value, delta, unit, min, max) {
  const remaining = delta > 0 ? max - value : value - min;
  return Math.min(Math.abs(delta), Math.max(0, Math.ceil(remaining / unit - 1e-8)));
}
