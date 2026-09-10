import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { registerUser, createProfile } from '../../services/firebase';
import { useStore, DriverProfile, Vehicle } from '../../hooks/useStore';
import { findVehiclePsiMatch } from '../../services/vehiclePsi';

const POPULAR_BRANDS = [
  'Toyota', 'Honda', 'Suzuki', 'Daihatsu', 'Mitsubishi',
  'Nissan', 'Hyundai', 'Kia', 'Isuzu', 'Wuling',
  'DFSK', 'MG', 'BYD', 'Lexus', 'BMW', 'Mercedes-Benz',
  'Mazda', 'Ford', 'Volkswagen', 'Audi', 'Lainnya',
];

type Step = 'account' | 'vehicle' | 'profile';

export default function RegisterScreen() {
  const { isDark } = useTheme();
  const setUser = useStore((s) => s.setUser);

  const [step, setStep] = useState<Step>('account');
  const [loading, setLoading] = useState(false);

  // Account fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  // Vehicle fields
  const [vehicleBrand, setVehicleBrand] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleYear, setVehicleYear] = useState('');
  const [showBrandPicker, setShowBrandPicker] = useState(false);

  // Driver profile fields
  const [driverProfile, setDriverProfile] = useState<DriverProfile>({
    ageRange: '',
    gender: '',
    drivingExperience: '',
    tollFrequency: '',
    speedingFrequency: '',
    phoneWhileDriving: '',
    hadTollAccident: null,
  });

  const bg = isDark ? '#121212' : '#F5F7FA';
  const cardBg = isDark ? '#1E1E1E' : '#FFFFFF';
  const textColor = isDark ? '#FFFFFF' : '#1A1A2E';
  const subText = isDark ? '#9E9E9E' : '#666';
  const inputBg = isDark ? '#2A2A2A' : '#F0F2F5';
  const borderColor = isDark ? '#333' : '#E0E0E0';
  const accent = '#2E7CF6';

  const STEPS: Step[] = ['account', 'vehicle', 'profile'];
  const stepIndex = STEPS.indexOf(step);

  const validateAccount = () => {
    if (!name.trim()) return Alert.alert('Error', 'Nama tidak boleh kosong');
    if (!email.trim()) return Alert.alert('Error', 'Email tidak boleh kosong');
    if (password.length < 6) return Alert.alert('Error', 'Password minimal 6 karakter');
    if (password !== confirmPassword) return Alert.alert('Error', 'Password tidak cocok');
    setStep('vehicle');
  };

  const validateVehicle = () => {
    if (!vehicleBrand) return Alert.alert('Error', 'Pilih merk kendaraan');
    if (!vehicleModel.trim()) return Alert.alert('Error', 'Masukkan model kendaraan');
    if (!vehicleYear || vehicleYear.length !== 4 || isNaN(Number(vehicleYear))) {
      return Alert.alert('Error', 'Masukkan tahun yang valid (contoh: 2020)');
    }
    const year = Number(vehicleYear);
    if (year < 1980 || year > new Date().getFullYear()) {
      return Alert.alert('Error', 'Tahun kendaraan tidak valid');
    }
    setStep('profile');
  };

  const validateProfile = () => {
    const { ageRange, gender, drivingExperience, tollFrequency, speedingFrequency, phoneWhileDriving, hadTollAccident } = driverProfile;
    if (!ageRange || !gender || !drivingExperience || !tollFrequency || !speedingFrequency || !phoneWhileDriving || hadTollAccident === null) {
      return Alert.alert('Error', 'Mohon lengkapi semua pertanyaan');
    }
    handleRegister();
  };

  const handleRegister = async () => {
    setLoading(true);
    try {
      const firebaseUser = await registerUser(email, password);
      const psiMatch = findVehiclePsiMatch({
        brand: vehicleBrand,
        model: vehicleModel.trim(),
        year: vehicleYear,
      });
      const vehicle: Vehicle = {
        id: Date.now().toString(),
        brand: vehicleBrand,
        model: vehicleModel.trim(),
        year: Number(vehicleYear),
        isPrimary: true,
        ...(psiMatch ? { recommendedTirePsi: psiMatch.psi } : {}),
      };
      const profile = {
        uid: firebaseUser.uid,
        name: name.trim(),
        driverID: 'ZEN-' + Math.random().toString(36).substr(2, 8).toUpperCase(),
        email: email.trim().toLowerCase(),
        vehicles: [vehicle],
        driverProfile,
        totalScore: 0,
        totalTrips: 0,
        friends: [],
        incomingFriendRequests: [],
        outgoingFriendRequests: [],
        friendRequestProfiles: {},
        dndEnabled: false,
        locationSharingEnabled: false,
        liveLocation: null,
      };
      await createProfile(profile);
      setUser(profile);
      router.replace('/drive');
    } catch (err: any) {
      Alert.alert('Registrasi Gagal', err.message || 'Terjadi kesalahan');
    } finally {
      setLoading(false);
    }
  };

  const updateProfile = (key: keyof DriverProfile, value: any) => {
    setDriverProfile((prev) => ({ ...prev, [key]: value }));
  };

  const OptionButton = ({
    label, selected, onPress,
  }: { label: string; selected: boolean; onPress: () => void }) => (
    <TouchableOpacity
      style={[
        styles.optionBtn,
        {
          backgroundColor: selected ? accent : inputBg,
          borderColor: selected ? accent : borderColor,
        },
      ]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <Text style={[styles.optionText, { color: selected ? '#FFF' : textColor }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );

  const QuestionBlock = ({
    question, children,
  }: { question: string; children: React.ReactNode }) => (
    <View style={styles.questionBlock}>
      <Text style={[styles.questionText, { color: textColor }]}>{question}</Text>
      <View style={styles.optionsRow}>{children}</View>
    </View>
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: cardBg }]}>
        <TouchableOpacity onPress={() => step === 'account' ? router.back() : setStep(STEPS[stepIndex - 1])}>
          <Ionicons name="arrow-back" size={24} color={textColor} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: textColor }]}>
          {step === 'account' ? 'Buat Akun' : step === 'vehicle' ? 'Data Kendaraan' : 'Profil Pengemudi'}
        </Text>
        <View style={{ width: 24 }} />
      </View>

      {/* Progress */}
      <View style={[styles.progressContainer, { backgroundColor: cardBg }]}>
        {STEPS.map((s, i) => (
          <View key={s} style={styles.progressItem}>
            <View style={[
              styles.progressDot,
              {
                backgroundColor: i <= stepIndex ? accent : borderColor,
                width: i === stepIndex ? 24 : 8,
              },
            ]} />
          </View>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* STEP 1: Account */}
        {step === 'account' && (
          <View style={[styles.card, { backgroundColor: cardBg }]}>
            <Text style={[styles.stepTitle, { color: textColor }]}>Informasi Akun</Text>
            <Text style={[styles.stepSubtitle, { color: subText }]}>
              Buat akun ZEN Driving Anda
            </Text>

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: subText }]}>Nama Lengkap / Nama Profil</Text>
              <TextInput
                style={[styles.input, { backgroundColor: inputBg, color: textColor, borderColor }]}
                placeholder="Nama yang terlihat oleh teman"
                placeholderTextColor={subText}
                value={name}
                onChangeText={setName}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: subText }]}>Email</Text>
              <TextInput
                style={[styles.input, { backgroundColor: inputBg, color: textColor, borderColor }]}
                placeholder="contoh@email.com"
                placeholderTextColor={subText}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: subText }]}>Password</Text>
              <View style={styles.passwordWrapper}>
                <TextInput
                  style={[styles.input, styles.passwordInput, { backgroundColor: inputBg, color: textColor, borderColor }]}
                  placeholder="Minimal 6 karakter"
                  placeholderTextColor={subText}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPass}
                />
                <TouchableOpacity style={styles.eyeBtn} onPress={() => setShowPass(!showPass)}>
                  <Ionicons name={showPass ? 'eye-off' : 'eye'} size={20} color={subText} />
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: subText }]}>Konfirmasi Password</Text>
              <TextInput
                style={[styles.input, { backgroundColor: inputBg, color: textColor, borderColor }]}
                placeholder="Ulangi password"
                placeholderTextColor={subText}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={!showPass}
              />
            </View>

            <TouchableOpacity
              style={[styles.nextBtn, { backgroundColor: accent }]}
              onPress={validateAccount}
            >
              <Text style={styles.nextBtnText}>Lanjut</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFF" />
            </TouchableOpacity>

            <TouchableOpacity onPress={() => router.replace('/auth/login')} style={styles.loginLink}>
              <Text style={[styles.loginLinkText, { color: subText }]}>
                Sudah punya akun? <Text style={{ color: accent }}>Masuk</Text>
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* STEP 2: Vehicle */}
        {step === 'vehicle' && (
          <View style={[styles.card, { backgroundColor: cardBg }]}>
            <Text style={[styles.stepTitle, { color: textColor }]}>Data Kendaraan</Text>
            <Text style={[styles.stepSubtitle, { color: subText }]}>
              Informasi kendaraan utama Anda
            </Text>

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: subText }]}>Merk Kendaraan</Text>
              <TouchableOpacity
                style={[styles.input, styles.pickerBtn, { backgroundColor: inputBg, borderColor }]}
                onPress={() => setShowBrandPicker(!showBrandPicker)}
              >
                <Text style={{ color: vehicleBrand ? textColor : subText }}>
                  {vehicleBrand || 'Pilih merk kendaraan'}
                </Text>
                <Ionicons name={showBrandPicker ? 'chevron-up' : 'chevron-down'} size={18} color={subText} />
              </TouchableOpacity>

              {showBrandPicker && (
                <View style={[styles.brandDropdown, { backgroundColor: cardBg, borderColor }]}>
                  {POPULAR_BRANDS.map((brand) => (
                    <TouchableOpacity
                      key={brand}
                      style={[styles.brandOption, { borderBottomColor: borderColor }]}
                      onPress={() => {
                        setVehicleBrand(brand);
                        setShowBrandPicker(false);
                      }}
                    >
                      <Text style={[styles.brandOptionText, { color: textColor }]}>{brand}</Text>
                      {vehicleBrand === brand && (
                        <Ionicons name="checkmark" size={16} color={accent} />
                      )}
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: subText }]}>Model Kendaraan</Text>
              <TextInput
                style={[styles.input, { backgroundColor: inputBg, color: textColor, borderColor }]}
                placeholder="Contoh: Avanza, Civic, Xpander"
                placeholderTextColor={subText}
                value={vehicleModel}
                onChangeText={setVehicleModel}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: subText }]}>Tahun Kendaraan</Text>
              <TextInput
                style={[styles.input, { backgroundColor: inputBg, color: textColor, borderColor }]}
                placeholder="Contoh: 2020"
                placeholderTextColor={subText}
                value={vehicleYear}
                onChangeText={setVehicleYear}
                keyboardType="numeric"
                maxLength={4}
              />
            </View>

            <View style={[styles.infoBox, { backgroundColor: isDark ? '#1A2A3A' : '#EBF4FF', borderColor: isDark ? '#1E4070' : '#BFDBFE' }]}>
              <Ionicons name="information-circle" size={18} color={accent} />
              <Text style={[styles.infoText, { color: isDark ? '#7BB8F8' : '#1E4070' }]}>
                Anda bisa menambah atau mengubah kendaraan kapan saja di halaman Profil
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.nextBtn, { backgroundColor: accent }]}
              onPress={validateVehicle}
            >
              <Text style={styles.nextBtnText}>Lanjut</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFF" />
            </TouchableOpacity>
          </View>
        )}

        {/* STEP 3: Driver Profile */}
        {step === 'profile' && (
          <View style={[styles.card, { backgroundColor: cardBg }]}>
            <Text style={[styles.stepTitle, { color: textColor }]}>Profil Pengemudi</Text>
            <Text style={[styles.stepSubtitle, { color: subText }]}>
              Bantu kami memahami kebiasaan berkendara Anda
            </Text>

            <QuestionBlock question="Usia">
              {(['17-25', '26-35', '36-45', '45-60'] as const).map((v) => (
                <OptionButton key={v} label={`${v} tahun`} selected={driverProfile.ageRange === v} onPress={() => updateProfile('ageRange', v)} />
              ))}
            </QuestionBlock>

            <QuestionBlock question="Jenis Kelamin">
              {(['Pria', 'Wanita'] as const).map((v) => (
                <OptionButton key={v} label={v} selected={driverProfile.gender === v} onPress={() => updateProfile('gender', v)} />
              ))}
            </QuestionBlock>

            <QuestionBlock question="Berapa lama Anda sudah mengemudi?">
              {[
                { label: '< 1 tahun', value: '<1' },
                { label: '1 - 3 tahun', value: '1-3' },
                { label: '3 - 5 tahun', value: '3-5' },
                { label: '> 5 tahun', value: '>5' },
              ].map((v) => (
                <OptionButton key={v.value} label={v.label} selected={driverProfile.drivingExperience === v.value} onPress={() => updateProfile('drivingExperience', v.value)} />
              ))}
            </QuestionBlock>

            <QuestionBlock question="Seberapa sering Anda menggunakan jalan tol?">
              {[
                { label: '1-2x/bulan (jarang)', value: 'jarang' },
                { label: '1-2x/minggu (sering)', value: 'sering' },
                { label: 'Hampir setiap hari', value: 'setiap-hari' },
              ].map((v) => (
                <OptionButton key={v.value} label={v.label} selected={driverProfile.tollFrequency === v.value} onPress={() => updateProfile('tollFrequency', v.value)} />
              ))}
            </QuestionBlock>

            <QuestionBlock question="Seberapa sering Anda melebihi batas kecepatan di jalan tol?">
              {[
                { label: 'Tidak pernah', value: 'tidak-pernah' },
                { label: 'Jarang', value: 'jarang' },
                { label: 'Cukup sering', value: 'cukup-sering' },
                { label: 'Sering', value: 'sering' },
                { label: 'Sangat sering', value: 'sangat-sering' },
              ].map((v) => (
                <OptionButton key={v.value} label={v.label} selected={driverProfile.speedingFrequency === v.value} onPress={() => updateProfile('speedingFrequency', v.value)} />
              ))}
            </QuestionBlock>

            <QuestionBlock question="Seberapa sering Anda bermain HP saat berkendara?">
              {[
                { label: 'Tidak pernah', value: 'tidak-pernah' },
                { label: 'Jarang', value: 'jarang' },
                { label: 'Cukup sering', value: 'cukup-sering' },
                { label: 'Sering', value: 'sering' },
                { label: 'Selalu', value: 'selalu' },
              ].map((v) => (
                <OptionButton key={v.value} label={v.label} selected={driverProfile.phoneWhileDriving === v.value} onPress={() => updateProfile('phoneWhileDriving', v.value)} />
              ))}
            </QuestionBlock>

            <QuestionBlock question="Apakah Anda pernah mengalami kecelakaan di jalan tol?">
              {[
                { label: 'Ya', value: true },
                { label: 'Tidak', value: false },
              ].map((v) => (
                <OptionButton key={String(v.value)} label={v.label} selected={driverProfile.hadTollAccident === v.value} onPress={() => updateProfile('hadTollAccident', v.value)} />
              ))}
            </QuestionBlock>

            <TouchableOpacity
              style={[styles.nextBtn, { backgroundColor: accent, opacity: loading ? 0.7 : 1 }]}
              onPress={validateProfile}
              disabled={loading}
            >
              <Text style={styles.nextBtnText}>{loading ? 'Membuat Akun...' : 'Selesai & Daftar'}</Text>
              {!loading && <Ionicons name="checkmark-circle" size={18} color="#FFF" />}
            </TouchableOpacity>
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    paddingTop: (StatusBar.currentHeight || 44) + 8,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  progressContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingVertical: 12,
    gap: 6,
  },
  progressItem: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  progressDot: {
    height: 8,
    borderRadius: 4,
  },
  scrollContent: {
    padding: 16,
  },
  card: {
    borderRadius: 20,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  stepTitle: {
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 6,
  },
  stepSubtitle: {
    fontSize: 14,
    marginBottom: 28,
    lineHeight: 20,
  },
  inputGroup: {
    marginBottom: 18,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  input: {
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 12,
    fontSize: 15,
    borderWidth: 1,
  },
  pickerBtn: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  passwordWrapper: {
    position: 'relative',
  },
  passwordInput: {
    paddingRight: 48,
  },
  eyeBtn: {
    position: 'absolute',
    right: 14,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  brandDropdown: {
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 4,
    overflow: 'hidden',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
  },
  brandOption: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  brandOptionText: {
    fontSize: 15,
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 24,
  },
  infoText: {
    fontSize: 13,
    flex: 1,
    lineHeight: 18,
  },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 14,
    marginTop: 8,
  },
  nextBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '700',
  },
  loginLink: {
    alignItems: 'center',
    marginTop: 16,
    paddingBottom: 4,
  },
  loginLinkText: {
    fontSize: 14,
  },
  questionBlock: {
    marginBottom: 20,
  },
  questionText: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 10,
    lineHeight: 20,
  },
  optionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  optionText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
