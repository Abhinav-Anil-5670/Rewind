import { useImperativeHandle, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLibrarySession } from '../store/LibraryContext';
import MenuList from '../components/MenuList';
import { metadata, playlistName } from '../library/collections';

const fields = { title: 'Title', artist: 'Artist', album: 'Album', genre: 'Genre', trackNumber: 'Track number' };
const titles = { edit: 'Edit Song', create: 'New Playlist', rename: 'Rename Playlist' };

export default function LibraryEditor({ editor, finish, dismiss, saved, wheelRef, reduced }) {
  const library = useLibrarySession();
  const { action, trackId, id } = editor;
  const { catalog, lists } = library.session;
  const editingSong = action === 'edit';
  const initial = editingSong ? catalog.byId.get(trackId) :
    { name: lists.find(list => list.id === id)?.name ?? '' };
  const values = useRef({ ...initial });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const color = finish.ink;

  async function save() {
    if (busy) return;
    try {
      const data = editingSong ? { tags: metadata(values.current) } : { name: playlistName(values.current.name, lists, id) };
      setBusy(true);
      if (await library.change(action, { trackId, id, ...data })) saved(data);
      else setBusy(false);
    } catch (err) {
      setBusy(false);
      setError(err.message);
    }
  }

  if (wheelRef) return <WheelEditor title={titles[action]} fields={editingSong ? fields : { name: 'Playlist name' }}
    {...{ values, finish, busy, error, dismiss, save, wheelRef, reduced }} setField={(key, text) => { setError(''); values.current[key] = text; }} />;

  return <Modal visible transparent animationType="none" onRequestClose={() => { if (!busy) dismiss(); }}>
    <SafeAreaView style={styles.backdrop}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.center}>
        <View style={[styles.editor, { backgroundColor: finish.paper, borderColor: finish.edge }]}>
          <View style={[styles.bar, { backgroundColor: finish.header[1] }]}>
            <Pressable accessibilityRole="button" disabled={busy} onPress={dismiss} style={styles.button}>
              <Text style={{ color }}>Cancel</Text>
            </Pressable>
            <Text accessibilityRole="header" style={[styles.heading, { color }]}>{titles[action]}</Text>
            <Pressable accessibilityRole="button" disabled={busy} onPress={save} style={styles.button}>
              <Text style={[styles.heading, { color }]}>{busy ? 'Saving…' : 'Save'}</Text>
            </Pressable>
          </View>
          {!!error && <Text accessibilityRole="alert" style={[styles.notice, { color }]}>{error}</Text>}
          <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={styles.fields}>
            {Object.entries(editingSong ? fields : { name: 'Playlist name' }).map(([key, label], i) =>
              <View key={key}>
                <Text style={{ color: finish.muted, fontSize: 13 }}>{label}</Text>
                <TextInput accessibilityLabel={label} autoFocus={i === 0} selectTextOnFocus={!editingSong}
                  keyboardType={key === 'trackNumber' ? 'number-pad' : 'default'}
                  autoCorrect={false} defaultValue={String(initial[key] ?? '')} maxLength={editingSong ? 512 : 80}
                  onChangeText={value => { setError(''); values.current[key] = value; }}
                  returnKeyType="done" onSubmitEditing={editingSong ? undefined : save}
                  style={[styles.input, { color, borderColor: finish.rule }]} />
              </View>)}
            {editingSong && <Text style={{ color: finish.muted }}>Changes apply only to your Rewind library.</Text>}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#0b131b99' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 14 },
  editor: { width: '100%', maxWidth: 480, maxHeight: '100%', borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  button: { minWidth: 64, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  heading: { fontWeight: '700', fontSize: 16, flexShrink: 1 },
  fields: { padding: 16, gap: 12 },
  input: { fontSize: 17, minHeight: 44, borderBottomWidth: 1 },
  notice: { padding: 12, fontWeight: '600' },
});

// A native Modal would cover the wheel. Keep field selection, Save and
// Cancel on the LCD and request the OS keyboard only for the selected field.
function WheelEditor({ title, fields, values, finish, busy, error, dismiss, save, wheelRef, reduced, setField }) {
  const [index, select] = useState(0);
  const [field, edit] = useState(null);
  const rows = Object.entries(fields).map(([id, label]) => ({
    id, title: label, subtitle: String(values.current[id] || '—'),
  })).concat([{ id: 'save', title: busy ? 'Saving…' : 'Save' }, { id: 'cancel', title: 'Cancel' }]);
  function activate(i) {
    if (busy) return;
    if (field) return edit(null);
    const key = rows[i].id;
    if (key === 'save') return save();
    if (key === 'cancel') return dismiss();
    edit(key);
  }
  useImperativeHandle(wheelRef, () => ({
    turn(steps) {
      if (busy || field) return 0;
      const next = Math.max(0, Math.min(rows.length - 1, index + steps));
      select(next);
      return Math.abs(next - index);
    },
    select: () => activate(index),
    back() {
      if (!busy) {
        if (field) edit(null);
        else dismiss();
      }
    },
  }));
  return <View style={{ flex: 1, backgroundColor: finish.paper }}>
    <Text accessibilityRole="header" style={[styles.heading, { padding: 9, color: finish.ink }]}>{title}</Text>
    {!!error && <Text accessibilityRole="alert" style={{ paddingHorizontal: 9, color: finish.ink }}>{error}</Text>}
    {field ? <View style={styles.fields}>
      <Text style={{ color: finish.muted }}>{fields[field]}</Text>
      <TextInput autoFocus selectTextOnFocus accessibilityLabel={fields[field]}
        defaultValue={String(values.current[field] ?? '')} maxLength={field === 'name' ? 80 : 512}
        keyboardType={field === 'trackNumber' ? 'numeric' : 'default'} autoCorrect={false}
        onChangeText={text => setField(field, text)}
        returnKeyType="done" onSubmitEditing={() => edit(null)} onBlur={() => edit(null)}
        style={[styles.input, { color: finish.ink, borderColor: finish.rule }]} />
    </View> : <MenuList rows={rows} index={index} reveal={index} activate={activate} finish={finish} reduced={reduced} />}
  </View>;
}
