import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, Alert, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { signIn, getProfile } from '../../services/firebase';
import { useStore } from '../../hooks/useStore';
import { Colors, Spacing, Radius, Typography } from '../../constants/theme';

export default function LoginScreen() {
  const setUser = useStore((s) => s.setUser);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!email || !password) { Alert.alert('Error', 'Please fill in all fields'); return; }
    try {
      setLoading(true);
      const cred = await signIn(email, password);
      const profile = await getProfile(cred.user.uid);
      setUser(profile);
      router.replace('/(tabs)/home');
    } catch (e: any) {
      Alert.alert('Login Failed', e.message);
    } finally { setLoading(false); }
  };

  return (
    <KeyboardAvoidingView style={s.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={s.header}>
        <Text style={s.zen}>ZEN</Text>
        <Text style={s.driving}>Driving</Text>
      </View>
      <View style={s.form}>
        <Text style={s.title}>Welcome back</Text>
        <TextInput style={s.input} placeholder="Email" placeholderTextColor={Colors.textMuted} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
        <TextInput style={s.input} placeholder="Password" placeholderTextColor={Colors.textMuted} value={password} onChangeText={setPassword} secureTextEntry />
        <TouchableOpacity style={s.btn} onPress={handleLogin} disabled={loading}>
          {loading ? <ActivityIndicator color={Colors.textOnPrimary} /> : <Text style={s.btnText}>Sign In</Text>}
        </TouchableOpacity>
        <TouchableOpacity onPress={() => router.push('/auth/register')}>
          <Text style={s.link}>Don't have an account? <Text style={s.linkGreen}>Register</Text></Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background, justifyContent: 'center', padding: Spacing.xl },
  header: { alignItems: 'center', marginBottom: Spacing.xxxl },
  zen: { fontSize: 48, fontWeight: '900', letterSpacing: 8, color: Colors.primary },
  driving: { fontSize: 16, fontWeight: '300', letterSpacing: 6, color: Colors.textSecondary, marginTop: -6 },
  form: { gap: Spacing.md },
  title: { fontSize: Typography.xxl, fontWeight: '700', color: Colors.textPrimary, marginBottom: Spacing.md },
  input: { backgroundColor: Colors.surface, borderRadius: Radius.md, padding: Spacing.lg, color: Colors.textPrimary, fontSize: Typography.md, borderWidth: 1, borderColor: Colors.border },
  btn: { backgroundColor: Colors.primary, borderRadius: Radius.md, padding: Spacing.lg, alignItems: 'center', marginTop: Spacing.sm },
  btnText: { color: Colors.textOnPrimary, fontWeight: '700', fontSize: Typography.md },
  link: { textAlign: 'center', color: Colors.textSecondary, marginTop: Spacing.md },
  linkGreen: { color: Colors.primary, fontWeight: '600' },
});
