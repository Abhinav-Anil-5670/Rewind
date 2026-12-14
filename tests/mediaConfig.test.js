import { execFileSync } from 'node:child_process';

// Evaluate the installed config plugins, including their defaults and merges.
// This checks Expo generation, not the final binary or the OS media session.
test('prebuild config supplies one playback service, iOS background audio and no recording permissions', () => {
  const result = execFileSync(process.execPath, [require.resolve('expo/bin/cli'), 'config', '--type', 'introspect', '--json'], {
    encoding: 'utf8', env: { ...process.env, EXPO_OFFLINE: '1', EXPO_NO_TELEMETRY: '1' },
  });
  const { android, ios } = JSON.parse(result)._internal.modResults;
  const { manifest } = android.manifest;
  const permissions = manifest['uses-permission'].map(entry => entry.$['android:name']);
  expect(permissions).toEqual(expect.arrayContaining([
    'android.permission.FOREGROUND_SERVICE', 'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
  ]));
  expect(permissions).not.toContain('android.permission.RECORD_AUDIO');
  expect(String(manifest.application[0].$['android:allowBackup'])).toBe('false');
  for (const access of ['READ', 'WRITE']) {
    const name = 'android.permission.' + access + '_EXTERNAL_STORAGE';
    expect(manifest['uses-permission'].filter(p => p.$['android:name'] === name)
      .map(p => p.$['tools:node'])).toEqual(['remove']);
  }
  const services = manifest.application[0].service.filter(entry =>
    entry.$['android:name'] === 'expo.modules.audio.service.AudioControlsService');
  expect(services).toHaveLength(1);
  expect(services[0].$).toMatchObject({ 'android:exported': 'false', 'android:foregroundServiceType': 'mediaPlayback' });
  const actions = services[0]['intent-filter'].flatMap(filter => filter.action.map(action => action.$['android:name']));
  expect(actions).toContain('androidx.media3.session.MediaSessionService');
  expect(ios.infoPlist.UIBackgroundModes).toContain('audio');
  expect(ios.infoPlist.NSMicrophoneUsageDescription).toBeUndefined();
});
