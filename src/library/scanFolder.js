const audio = /\.(mp3|flac|m4a|aac|wav)$/i;

// Only positive discoveries are committed during traversal. Absences are
// reconciled once, after every directory was successfully enumerated.
export async function scanFolder({ root, list, db, known, ingest, cancelled, progress, publish,
  authoritative = false, limit = 50000 }) {
  const previous = new Map((await db.sources()).map(item => [item.uri, item]));
  const seen = new Set();
  const visited = new Set();
  const pending = [root];
  const result = { checked: 0, added: 0, duplicates: 0, unchanged: 0, failed: 0, issues: [], status: 'complete' };
  let count = 0;
  let additions = [];
  let last = 0;
  const issue = message => {
    if (result.issues.length < 12) result.issues.push(message);
    result.failed++;
  };
  async function update() {
    if (additions.length) await publish(additions);
    additions = [];
    progress({ ...result });
    last = Date.now();
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  outer: while (pending.length && !cancelled()) {
    if (additions.length && (result.added === additions.length || Date.now() - last > 300)) await update();
    if (cancelled()) break;
    const directory = pending.pop();
    if (visited.has(directory)) continue;
    visited.add(directory);
    let entries;
    try {
      entries = await list(directory);
    } catch {
      issue(directory === root ? 'Cannot read the music folder. Choose it again in Settings.' :
        'A subfolder was inaccessible. Check its permissions and retry.');
      continue;
    }
    for (const entry of entries) {
      if (cancelled()) break outer;
      if (++count > limit) {
        issue('Folder too large. Choose a smaller folder.');
        break outer;
      }
      if (Date.now() - last > 300) await update();
      else if (count % 128 === 0) await new Promise(resolve => setTimeout(resolve, 0));
      if (cancelled()) break outer;
      if (entry.directory) {
        pending.push(entry.uri);
        continue;
      }
      if (!audio.test(entry.name) || seen.has(entry.uri)) continue;
      seen.add(entry.uri);
      result.checked++;
      const old = previous.get(entry.uri);
      const track = old && known.get(old.trackId);
      if (track && !track.unavailable && old.root === root && entry.size > 0 && entry.modified > 0 &&
          old.size === entry.size && old.modified === entry.modified) {
        result.unchanged++;
        continue;
      }
      try {
        const item = await ingest({ ...entry, root, previousId: old?.trackId }, db, known);
        if (item.error) { issue(entry.name + ' — ' + item.error); continue; }
        if (item.duplicate || item.restored) result.duplicates++;
        else result.added++;
        if (item.warnings?.length && result.issues.length < 12) result.issues.push(entry.name + ' — ' + item.warnings.join(', '));
        if (item.track && old && old.trackId !== item.track.id) result.replaced = true;
        else if (item.track) additions.push(item.track);
      } catch {
        issue(entry.name + ' — Download locally and check access or storage.');
      }
    }
  }
  if (additions.length) await publish(additions);
  if (cancelled()) result.status = 'cancelled';
  else if (result.failed) result.status = 'partial';
  else if (authoritative) result.reconciled = await db.finishFolder(root, seen);
  else if ([...previous.values()].some(row => row.root !== root || !seen.has(row.uri))) {
    result.status = 'partial';
    result.issues.push('Missing paths kept. Use an installed build to verify removals.');
  }
  return result;
}
