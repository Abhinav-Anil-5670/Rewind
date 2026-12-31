(() => {
  const api = 'https://api.github.com/repos/Abhinav-Anil-5670/Rewind';
  const ttl = 60 * 60 * 1000;
  const count = value => Number.isSafeInteger(value) && value >= 0;
  const version = value => typeof value === 'string' && /^v?\d+\.\d+\.\d+$/.test(value);
  const apk = /^Rewind(?:-v\d+\.\d+\.\d+)?\.apk$/;

  async function request(path, signal) {
    const response = await fetch(api + path, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!response.ok) throw new Error('GitHub unavailable');
    return response.json();
  }

  async function downloads(signal) {
    const seen = new Set();
    let total = 0;
    for (let page = 1; ; page++) {
      const releases = await request('/releases?per_page=100&page=' + page, signal);
      if (!Array.isArray(releases)) return null;
      for (const release of releases) {
        if (release.draft || release.prerelease) continue;
        if (release.draft !== false || release.prerelease !== false || !Array.isArray(release.assets)) return null;
        for (const asset of release.assets) {
          if (!apk.test(asset.name) || seen.has(asset.id)) continue;
          if (!count(asset.id) || !count(asset.download_count)) return null;
          seen.add(asset.id);
          total += asset.download_count;
        }
      }
      if (releases.length < 100) return seen.size ? total : null;
    }
  }

  async function show(id, load, valid = count) {
    const key = 'rewind.github.v1.' + id;
    let value;
    try {
      const cached = JSON.parse(localStorage.getItem(key));
      const age = Date.now() - cached?.time;
      if (age >= 0 && age < ttl && valid(cached.value)) value = cached.value;
    } catch {
      // Storage can be blocked, even when the network is available.
    }
    if (value === undefined) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        value = await load(controller.signal);
        if (!valid(value)) return;
      } catch {
        return;
      } finally {
        clearTimeout(timeout);
      }
      try {
        localStorage.setItem(key, JSON.stringify({ time: Date.now(), value }));
      } catch {
        // Caching is optional.
      }
    }
    document.getElementById(id).textContent = value.toLocaleString();
    if (id === 'release') {
      document.getElementById('version').textContent = value;
      const [major, minor] = value.replace(/^v/, '').split('.').map(Number);
      const hasSnake = major > 1 || (major === 1 && minor >= 4);
      document.getElementById('snake-status').textContent = hasSnake
        ? 'Android · Available since v1.4.0' : 'Android · Preview for v1.4.0';
      const available = major > 1 || (major === 1 && minor >= 3);
      document.getElementById('widget-status').textContent = available
        ? 'Android · Available since v1.3.0' : 'Android · Coming in v1.3.0';
      document.getElementById('widget-availability').textContent = available
        ? 'Included in the stable download.' : 'These widgets aren’t in the stable download yet.';
    }
  }

  show('stars', async signal => (await request('', signal)).stargazers_count);
  show('release', async signal => {
    const release = await request('/releases/latest', signal);
    return release.draft === false && release.prerelease === false ? release.tag_name : null;
  }, version);
  show('downloads', downloads);
})();
