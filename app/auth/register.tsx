import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, Alert, ActivityIndicator, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { signUp } from '../../services/firebase';
import { useStore } from '../../hooks/useStore';
import { Colors, Spacing, Radius, Typography } from '../../constants/theme';

export default function RegisterScreen() {
  const setUser = useStore((s) => s.setUser);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    if (!name || !email || !password) { Alert.alert('Error', 'Please fill in all fields'); return; }
    try {
      setLoading(true);
      const profile = await signUp(email, password, name);
      setUser(profile);
      router.replace('/(tabs)/home');
    } catch (e: any) {
      Alert.alert('Registration Failed', e.message);
    } finally { setLoading(false); }
  };

  return (
    <KeyboardAvoidingView style={s.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <View style={s.header}>
          <Text style={s.zen}>ZEN</Text>
          <Text style={s.driving}>Driving</Text>
        </View>
        <View style={s.form}>
          <Text style={s.title}>Create account</Text>
          <TextInput style={s.input} placeholder="Full Name" placeholderTextColor={Colors.textMuted} value={name} onChangeText={setName} />
          <TextInput style={s.input} placeholder="Email" placeholderTextColor={Colors.textMuted} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
          <TextInput style={s.input} placeholder="Password (min 6 characters)" placeholderTextColor={Colors.textMuted} value={password} onChangeText={setPassword} secureTextEntry />
          <TouchableOpacity style={s.btn} onPress={handleRegister} disabled={loading}>
            {loading ? <ActivityIndicator color={Colors.textOnPrimary} /> : <Text style={s.btnText}>Create Account</Text>}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.back()}>
            <Text style={s.link}>Already have an account? <Text style={s.linkGreen}>Sign In</Text></Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: Spacing.xl },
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
