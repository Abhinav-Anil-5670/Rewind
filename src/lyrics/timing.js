// All cue boundaries use milliseconds. A positive LRC offset advances the text.
function normalize(rows, offset, duration) {
  if (rows.length > 8192) return [];
  const cues = [];
  for (const row of rows.filter(r => Number.isSafeInteger(r?.timeMs) && r.timeMs >= 0 &&
    typeof r.text === 'string').sort((a, b) => a.timeMs - b.timeMs)) {
    const timeMs = Math.max(0, row.timeMs - offset);
    if (duration > 0 && timeMs >= duration * 1000) continue;
    const text = row.text.trim();
    if (text.length > 2048) continue;
    const last = cues.at(-1);
    if (last?.timeMs === timeMs) {
      if (text && text !== last.text && last.text.length + text.length < 2048) {
        last.text = [last.text, text].filter(Boolean).join('\n');
      }
    } else cues.push({ timeMs, text });
  }
  return cues.some(cue => cue.text) ? cues : [];
}

export function parseLrc(input, duration) {
  if (typeof input !== 'string' || input.length > 262144) return [];
  const rows = [];
  let offset = 0;
  let budget = 262144;
  for (const raw of input.split(/\r\n?|\n/)) {
    const line = raw.trim();
    const tag = /^\[offset:\s*([+-]?\d{1,6})\]$/i.exec(line);
    if (tag) { offset = Number(tag[1]); continue; }
    const stamp = /\[(\d{1,4}):([0-5]\d)(?:[.:](\d{1,3}))?\]\s*/y;
    let end = 0, match;
    const times = [];
    while ((match = stamp.exec(line))) {
      times.push((+match[1] * 60 + +match[2]) * 1000 + Number((match[3] || '').padEnd(3, '0')));
      end = stamp.lastIndex;
    }
    const text = line.slice(end).trim();
    if (/^\[\d+:/.test(text)) continue;
    budget -= times.length * (text.length + 1);
    if (budget < 0 || rows.length + times.length > 8192) return [];
    for (const timeMs of times) rows.push({ timeMs, text });
  }
  return normalize(rows, offset, duration);
}

export function embeddedCues(candidates, duration) {
  if (!Array.isArray(candidates)) return [];
  for (const item of candidates) {
    const cues = item?.kind === 'sylt' && [0, 1].includes(item.contentType) && Array.isArray(item.entries)
      ? normalize(item.entries, 0, duration) : parseLrc(item?.text, duration);
    if (cues.length) return cues;
  }
  return [];
}

export function activeLine(cues, seconds, advance = 0) {
  const ms = Math.round(seconds * 1000) + advance;
  let low = 0, high = cues.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (cues[mid].timeMs <= ms) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

// activeLine adds the source adjustment, so seeking must subtract it.
export function cuePosition(cue, advance, duration) {
  if (!cue?.text?.trim() || !Number.isSafeInteger(cue.timeMs) || cue.timeMs < 0 ||
      !Number.isFinite(advance) || !Number.isFinite(duration) || duration <= 0) return null;
  // Stay inside the track so an adjustment cannot skip to the next item.
  return Math.max(0, Math.min(duration - 0.001, (cue.timeMs - advance) / 1000));
}
