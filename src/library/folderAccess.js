import { requireOptionalNativeModule } from 'expo';
import { Directory } from 'expo-file-system';
import { Platform } from 'react-native';

const native = requireOptionalNativeModule('RewindFolder');
const android = Platform.OS === 'android';
const localTree = 'content://com.android.externalstorage.documents/tree/';
export const folderHelp = android ? 'Local folders play in place. Other providers may need offline copies.' :
  native ? 'Rewind saves a folder bookmark and offline copies.' : 'Expo Go copies music. Select the folder again after restart.';

function displayName(uri) {
  try { return decodeURIComponent(uri.replace(/\/$/, '').split('/').pop()).split(/[/:]/).pop(); }
  catch { return 'Music'; }
}

export async function chooseFolder() {
  try {
    if (!android && native) return await native.pick();
    const picked = await Directory.pickDirectoryAsync();
    if (!picked) return null;
    const uri = android ? picked.uri.replace(/\/$/, '') : picked.uri;
    return { uri, name: displayName(uri), temporary: !android };
  } catch (error) {
    if (/cancel/i.test(error.code + ' ' + error.message)) return null;
    throw error;
  }
}

export async function releaseFolder(folder) {
  if (android && native && folder?.uri) await native.release(folder.uri);
}

async function expoList(uri) {
  const directory = new Directory(uri);
  if (!directory.exists) throw new Error('Folder unavailable');
  const records = [];
  for (const child of directory.list()) {
    if (child instanceof Directory) records.push({ uri: child.uri, directory: true });
    else {
      records.push({ uri: child.uri, name: displayName(child.uri), size: child.size, modified: child.modificationTime });
    }
    if (records.length % 32 === 0) await new Promise(resolve => setTimeout(resolve, 0));
  }
  return records;
}

export function accessFolder(folder) {
  const root = folder.uri;
  const scoped = !android && native && folder.bookmark;
  return {
    root,
    // AndroidX DocumentFile.listFiles can return a partial array on query
    // failure. Only a checked native cursor may confirm Android removals.
    authoritative: !!native && (android || !!scoped),
    async list(uri) {
      const entries = android && native ? await native.list(root, uri)
        : scoped ? await native.list(folder.bookmark, uri === root ? null : uri) : await expoList(uri);
      for (const entry of entries) {
        if (entry.directory) continue;
        if (entry.size < 0) entry.size = null;
        entry.reference = android && root.startsWith(localTree) && entry.size > 0;
        if (scoped) entry.stage = () => native.stage(folder.bookmark, entry.uri);
      }
      return entries;
    },
  };
}
