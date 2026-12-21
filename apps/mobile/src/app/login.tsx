import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true); setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (err) setError(err.message);
    setBusy(false);
  }

  return (
    <SafeAreaView style={s.root}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.body}>
        <Text style={s.title}>Campus OS</Text>
        <Text style={s.sub}>Sign in with your college account</Text>
        <TextInput style={s.input} placeholder="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address"
          value={email} onChangeText={setEmail} accessibilityLabel="Email" />
        <TextInput style={s.input} placeholder="Password" secureTextEntry autoComplete="password"
          value={password} onChangeText={setPassword} onSubmitEditing={submit} accessibilityLabel="Password" />
        {error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
        <Pressable style={[s.btn, (busy || !email || !password) && s.btnOff]} disabled={busy || !email || !password} onPress={submit} accessibilityRole="button">
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Sign in</Text>}
        </Pressable>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff' },
  body: { flex: 1, justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 32, fontWeight: '700' },
  sub: { color: '#555', marginBottom: 12 },
  input: { borderWidth: 1, borderColor: '#d0d5dd', borderRadius: 10, padding: 14, fontSize: 16 },
  error: { color: '#b42318' },
  btn: { backgroundColor: '#1d4ed8', borderRadius: 10, padding: 14, alignItems: 'center' },
  btnOff: { opacity: 0.5 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
