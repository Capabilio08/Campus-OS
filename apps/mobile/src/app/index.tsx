import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '../lib/session';
import { supabase } from '../lib/supabase';

export default function Home() {
  const { session, colleges, college, selectCollege, error } = useSession();

  return (
    <SafeAreaView style={s.root}>
      <View style={s.body}>
        <Text style={s.title}>{college ? college.collegeName : 'Choose your college'}</Text>
        <Text style={s.sub}>{session?.user.email}{college ? ` · ${college.roleCode}` : ''}</Text>
        {error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
        {!college && colleges.map((c) => (
          <Pressable key={c.collegeId} style={s.card} onPress={() => selectCollege(c.collegeId)} accessibilityRole="button">
            <Text style={s.cardTitle}>{c.collegeName}</Text>
            <Text style={s.sub}>{c.roleCode}</Text>
          </Pressable>
        ))}
        {!college && !error && colleges.length === 0 && <Text style={s.sub}>No college linked to this account.</Text>}
        {/* Role-based home screens (student / faculty / parent / admin) mount here once college.roleCode is known. */}
      </View>
      <Pressable style={s.out} onPress={() => supabase.auth.signOut()} accessibilityRole="button">
        <Text style={s.outText}>Sign out</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff' },
  body: { flex: 1, padding: 24, gap: 10 },
  title: { fontSize: 26, fontWeight: '700' },
  sub: { color: '#555' },
  error: { color: '#b42318' },
  card: { borderWidth: 1, borderColor: '#d0d5dd', borderRadius: 12, padding: 16 },
  cardTitle: { fontSize: 17, fontWeight: '600' },
  out: { padding: 20, alignItems: 'center' },
  outText: { color: '#1d4ed8', fontSize: 16 },
});
