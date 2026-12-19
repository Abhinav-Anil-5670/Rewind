import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useLibrarySession } from '../store/LibraryContext';
import { FAVORITES } from '../library/collections';

function confirm(title, description, label, proceed) {
  Alert.alert(title, description, [
    { text: 'Cancel', style: 'cancel' },
    { text: label, style: 'destructive', onPress: proceed },
  ]);
}

export function useLibraryActions(route, back, dispatch) {
  const clearing = useRef(false);
  const [editor, setEditor] = useState(null);
  const { change, remove, session } = useLibrarySession();
  const { engine, catalog, lists } = session;
  const { id, page, listId } = route;
  const list = lists?.find(item => item.id === id);
  const track = catalog.byId.get(id);
  const reset = () => dispatch({ type: 'reset' });

  async function commit(action, data, after) {
    if (await change(action, data)) after?.();
  }

  function run(row) {
    switch (row.action) {
      case 'cancelHistory': return back();
      case 'clearHistory':
        if (clearing.current) return;
        clearing.current = true;
        back();
        return engine.history.clear(id).catch(() => Alert.alert('Rewind', 'Could not update history. Try again.'))
          .finally(() => { clearing.current = false; });
      case 'reset': return confirm('Reset Rewind?',
        'Delete all Rewind copies, playlists, listening time and settings on this device? Original files stay in place.',
        'Reset', () => commit('reset', {}, reset));
      case 'create': return setEditor({ action: 'create', trackId: page === 'Add to Playlist' ? id : undefined });
      case 'rename': return setEditor({ action: 'rename', id });
      case 'edit': return setEditor({ action: 'edit', trackId: id });
      case 'deleteList': return confirm('Delete “' + list.name + '”?', 'Songs stay in your library.', 'Delete',
        () => commit('deleteList', { id }, back));
      case 'membership': {
        const data = page === 'Add Songs' ? { id, trackId: row.id } : { id: row.listId, trackId: id };
        return commit(row.checked ? 'remove' : 'add', data);
      }
      case 'favorite': {
        const favorite = lists.find(item => item.id === FAVORITES).ids.includes(id);
        return commit(favorite ? 'remove' : 'add', { id: FAVORITES, trackId: id }, back);
      }
      case 'up':
      case 'down':
      case 'removeMember':
        return commit(row.action === 'removeMember' ? 'remove' : row.action, { id: listId, trackId: id }, back);
      case 'delete': return confirm('Delete “' + track.title + '”?',
        'Remove the library entry, any Rewind copy, listening time and playlist and queue entries? Your original stays in place. Folder files can return on rescan.',
        'Delete', () => remove(track, reset));
      case 'next':
      case 'append':
      case 'remove':
        engine.edit(id, row.action);
        back();
        break;
    }
  }

  function saved({ tags }) {
    setEditor(null);
    if (tags) dispatch({ type: 'edited', tags: { ...tags, albumArtist: track?.albumArtist } });
  }
  return { editor, run, saved, dismiss: () => setEditor(null), list };
}
