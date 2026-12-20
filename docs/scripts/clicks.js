// A quiet strike and a shorter return, with no samples or connection to the music path.
export function wheelFeedback(prefs) {
  const Context = window.AudioContext || window.webkitAudioContext;
  let context, buffer, last = -1;

  function unlock() {
    if (!prefs.clicks || !Context) return;
    try {
      if (!context) {
        context = new Context();
        const rate = context.sampleRate;
        buffer = context.createBuffer(1, Math.round(.024 * rate), rate);
        const samples = buffer.getChannelData(0);
        for (let i = 0; i < samples.length; i++) {
          const t = i / rate;
          const strike = Math.sin(2 * Math.PI * 1580 * t) + .45 * Math.sin(2 * Math.PI * 3170 * t);
          const release = Math.max(0, t - .008);
          samples[i] = .031 * strike * Math.exp(-620 * t) +
            .014 * Math.sin(2 * Math.PI * 930 * release) * Math.exp(-410 * release);
        }
      }
      if (context.state === 'suspended') context.resume().catch(() => {});
    } catch {
      // Unavailable feedback must never interfere with playback.
    }
  }

  function tick() {
    if (!prefs.clicks || !prefs.volume || !Context) return;
    unlock();
    if (!buffer || context.currentTime - last < .036) return;
    const sound = context.createBufferSource();
    sound.buffer = buffer;
    const gain = context.createGain();
    gain.gain.value = Math.min(1, prefs.volume / 65);
    sound.connect(gain).connect(context.destination);
    last = context.currentTime;
    sound.start();
  }
  return { supported: Boolean(Context), unlock, tick };
}
