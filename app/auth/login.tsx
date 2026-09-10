import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, Alert, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { loginUser, getProfile, resetPassword } from '../../services/firebase';
import { useStore } from '../../hooks/useStore';
import { Colors, Spacing, Radius, Typography } from '../../constants/theme';

export default function LoginScreen() {
  const setUser = useStore((s) => s.setUser);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);

  const handleLogin = async () => {
    if (!email || !password) { Alert.alert('Error', 'Please fill in all fields'); return; }
    try {
      setLoading(true);
      const user = await loginUser(email, password);   // returns cred.user directly
const profile = await getProfile(user.uid);
      setUser(profile);
      router.replace('/drive');
    } catch (e: any) {
      Alert.alert('Login Failed', e.message);
    } finally { setLoading(false); }
  };

  const handleForgotPassword = async () => {
    const targetEmail = email.trim();
    if (!targetEmail) {
      Alert.alert('Email required', 'Enter your email first, then tap Forgot password again.');
      return;
    }
    try {
      setResetting(true);
      await resetPassword(targetEmail);
      Alert.alert('Reset link sent', `Check ${targetEmail} for the password reset link.`);
    } catch (e: any) {
      Alert.alert('Reset failed', e.message ?? 'Could not send reset email. Try again.');
    } finally {
      setResetting(false);
    }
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
        <View style={s.passwordBox}>
          <TextInput
            style={s.passwordInput}
            placeholder="Password"
            placeholderTextColor={Colors.textMuted}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
          />
          <TouchableOpacity
            style={s.eyeBtn}
            onPress={() => setShowPassword((value) => !value)}
            accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
          >
            <Ionicons name={showPassword ? 'eye-off' : 'eye'} size={20} color={Colors.textMuted} />
          </TouchableOpacity>
        </View>
        <TouchableOpacity style={s.forgotBtn} onPress={handleForgotPassword} disabled={resetting}>
          {resetting ? (
            <ActivityIndicator color={Colors.primary} size="small" />
          ) : (
            <Text style={s.forgotText}>Forgot password?</Text>
          )}
        </TouchableOpacity>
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
  passwordBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  passwordInput: {
    flex: 1,
    padding: Spacing.lg,
    color: Colors.textPrimary,
    fontSize: Typography.md,
  },
  eyeBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  forgotBtn: { alignSelf: 'flex-end', minHeight: 28, justifyContent: 'center' },
  forgotText: { color: Colors.primary, fontWeight: '700', fontSize: Typography.sm },
  btn: { backgroundColor: Colors.primary, borderRadius: Radius.md, padding: Spacing.lg, alignItems: 'center', marginTop: Spacing.sm },
  btnText: { color: Colors.textOnPrimary, fontWeight: '700', fontSize: Typography.md },
  link: { textAlign: 'center', color: Colors.textSecondary, marginTop: Spacing.md },
  linkGreen: { color: Colors.primary, fontWeight: '600' },
});
