import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  TouchableOpacity,
  Modal,
  TouchableWithoutFeedback,
  TextInput,
} from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { authService } from '../../api/auth.service';
import { Button } from '../../components/common/Button';
import { InputField } from '../../components/common/InputField';
import { colors, typography, spacing, borderRadius } from '../../theme';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AuthStackParamList } from '../../types';

import { AppIcon } from '../../components/common/AppIcon';
type Props = NativeStackScreenProps<AuthStackParamList, 'Login'>;

export const LoginScreen: React.FC<Props> = ({ navigation }) => {
  const { login, loginWithResponse } = useAuth();
  const { showError, showSuccess } = useToast();
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Trạng thái khôi phục tài khoản đang chờ xóa
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [restoreAccount, setRestoreAccount] = useState('');
  const [restoreDaysRemaining, setRestoreDaysRemaining] = useState(30);
  const [restoreOtpCode, setRestoreOtpCode] = useState('');
  const [restoreOtpPreview, setRestoreOtpPreview] = useState('');
  const [isRestoring, setIsRestoring] = useState(false);
  const [isResendingOtp, setIsResendingOtp] = useState(false);
  const [restoreStep, setRestoreStep] = useState<'prompt' | 'otp'>('prompt');

  const handleLogin = async () => {
    if (!account.trim() || !password.trim()) {
      showError('Vui lòng nhập tài khoản và mật khẩu.');
      setErrorMsg('Vui lòng nhập tài khoản và mật khẩu.');
      return;
    }

    setErrorMsg('');
    setLoading(true);
    try {
      const res = await login({ account: account.trim(), password: password.trim() });
      if (res?.requiresRestore) {
        const accTarget = res.account || account.trim();
        const daysLeft = res.daysRemaining || 30;
        setRestoreAccount(accTarget);
        setRestoreDaysRemaining(daysLeft);
        setRestoreOtpPreview(res.previewOtp || '');
        setRestoreOtpCode('');
        setRestoreStep('prompt');
        setShowRestoreModal(true);

        return;
      }
      showSuccess('Đăng nhập thành công!');
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Đăng nhập thất bại. Vui lòng kiểm tra lại thông tin.';
      setErrorMsg(msg);
      showError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleResendRestoreOtp = async () => {
    setIsResendingOtp(true);
    try {
      const res = await authService.sendRestoreOtp(restoreAccount);
      if (res.previewOtp) {
        setRestoreOtpPreview(res.previewOtp);
      }
      showSuccess('Mã OTP khôi phục mới đã được gửi thành công!');
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Không thể gửi lại mã OTP.');
    } finally {
      setIsResendingOtp(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreOtpCode.trim()) {
      showError('Vui lòng nhập mã OTP.');
      return;
    }

    setIsRestoring(true);
    try {
      const res = await authService.restoreAccount(restoreAccount, restoreOtpCode.trim());
      setShowRestoreModal(false);
      await loginWithResponse(res);
      Alert.alert(
        'Khôi phục thành công! 🎉',
        'Tài khoản của bạn đã được kích hoạt lại bình thường. Chào mừng bạn quay trở lại!',
        [{ text: 'Đồng ý' }]
      );
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Mã OTP không chính xác hoặc đã hết hạn.');
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.headerBox}>
          <View style={styles.logoBadge}>
            <AppIcon name="hospital-building" style={styles.logoSymbol} standalone />
          </View>
          <Text style={styles.appTitle}>Family Health Assistant</Text>
          <Text style={styles.subtitle}>Sổ tay quản lý sức khỏe & Trợ lý y tế gia đình</Text>
        </View>

        <View style={styles.cardForm}>
          <Text style={styles.formTitle}>Đăng nhập tài khoản</Text>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}><AppIcon name="alert-outline" color="#D97706" /> {errorMsg}</Text>
            </View>
          ) : null}

          <InputField
            label="Email hoặc Số điện thoại"
            placeholder="Nhập email hoặc số điện thoại"
            value={account}
            onChangeText={setAccount}
            autoCapitalize="none"
            keyboardType="email-address"
          />

          <InputField
            label="Mật khẩu"
            placeholder="Nhập mật khẩu của bạn"
            value={password}
            onChangeText={setPassword}
            isPassword
          />

          <TouchableOpacity
            style={styles.forgotPassBtn}
            onPress={() => navigation.navigate('ForgotPassword')}
          >
            <Text style={styles.forgotPassText}>Quên mật khẩu?</Text>
          </TouchableOpacity>

          <Button
            title="Đăng nhập"
            onPress={handleLogin}
            loading={loading}
            style={styles.submitBtn}
          />

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>Chưa có tài khoản? </Text>
            <TouchableOpacity onPress={() => navigation.navigate('Register')}>
              <Text style={styles.registerLink}>Đăng ký ngay</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      {/* Modal Khôi phục tài khoản đã bị xóa (trong vòng 30 ngày) */}
      <Modal visible={showRestoreModal} animationType="fade" transparent onRequestClose={() => { if (!isRestoring) setShowRestoreModal(false); }}>
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => !isRestoring && setShowRestoreModal(false)}
        >
          <TouchableWithoutFeedback>
            <View style={styles.restoreModalCard}>
              {restoreStep === 'prompt' ? (
                <>
                  <View style={styles.restoreIconBadge}>
                    <AppIcon name="alert-outline" color="#D97706" style={{ fontSize: 32 }} standalone />
                  </View>
                  <Text style={styles.restoreTitle}>Tài khoản này đã bị xoá</Text>
                  <Text style={styles.restoreSubtitle}>
                    Tài khoản <Text style={{ fontWeight: '700', color: colors.textPrimary }}>{restoreAccount}</Text> đã được yêu cầu xoá trước đó.
                  </Text>

                  <View style={styles.restoreDaysBox}>
                    <Text style={styles.restoreDaysNumber}>{restoreDaysRemaining}</Text>
                    <Text style={styles.restoreDaysLabel}>ngày còn lại trong hạn 30 ngày để khôi phục</Text>
                  </View>

                  <View style={styles.restorePromptQuestionBox}>
                    <Text style={styles.restorePromptQuestionText}>
                      <AppIcon name="help-circle-outline" /> <Text style={{ fontWeight: '700' }}>Bạn có muốn khôi phục lại không?</Text>
                    </Text>
                    <Text style={styles.restorePromptNotice}>
                      Hệ thống sẽ gửi mã xác nhận OTP về email/SĐT của bạn để bảo mật và xác minh quyền chủ tài khoản.
                    </Text>
                  </View>

                  <View style={styles.modalActionRow}>
                    <Button
                      title="Không / Hủy"
                      variant="outline"
                      onPress={() => setShowRestoreModal(false)}
                      style={{ flex: 1, marginRight: spacing.xs }}
                    />
                    <Button
                      title="Khôi phục tài khoản 🛡️"
                      onPress={() => setRestoreStep('otp')}
                      style={{ flex: 1.6, marginLeft: spacing.xs }}
                    />
                  </View>
                </>
              ) : (
                <>
                  <View style={[styles.restoreIconBadge, { backgroundColor: '#ECFDF5' }]}>
                    <AppIcon name="lock-outline" style={{ fontSize: 32 }} standalone />
                  </View>
                  <Text style={styles.restoreTitle}>Xác nhận mã OTP khôi phục</Text>
                  <Text style={styles.restoreSubtitle}>
                    Mã xác thực OTP 6 chữ số đã được gửi đến: <Text style={{ fontWeight: '700', color: colors.textPrimary }}>{restoreAccount}</Text>
                  </Text>

                  <TextInput
                    style={styles.otpInput}
                    placeholder="Nhập 6 số OTP"
                    placeholderTextColor={colors.textSecondary}
                    value={restoreOtpCode}
                    onChangeText={setRestoreOtpCode}
                    keyboardType="numeric"
                    maxLength={6}
                    autoFocus
                  />

                  <View style={styles.resendOtpRow}>
                    <Text style={styles.otpNoticeSmall}>Chưa nhận được mã? </Text>
                    <TouchableOpacity onPress={handleResendRestoreOtp} disabled={isResendingOtp}>
                      <Text style={styles.resendOtpLink}>
                        {isResendingOtp ? 'Đang gửi lại...' : <>{"Gửi lại mã OTP "}<AppIcon name="refresh" /></>}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.modalActionRow}>
                    <Button
                      title="Quay lại"
                      variant="outline"
                      onPress={() => setRestoreStep('prompt')}
                      disabled={isRestoring}
                      style={{ flex: 1, marginRight: spacing.xs }}
                    />
                    <Button
                      title={isRestoring ? 'Đang khôi phục...' : 'Xác nhận khôi phục 🚀'}
                      onPress={handleConfirmRestore}
                      loading={isRestoring}
                      style={{ flex: 1.6, marginLeft: spacing.xs }}
                    />
                  </View>
                </>
              )}
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  headerBox: {
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  logoBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  logoSymbol: {
    fontSize: 36,
  },
  appTitle: {
    ...typography.h1,
    color: colors.primaryDark,
    textAlign: 'center',
  },
  subtitle: {
    ...typography.bodyRegular,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  cardForm: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  formTitle: {
    ...typography.h2,
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  errorBox: {
    backgroundColor: colors.statusDangerBg,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    marginBottom: spacing.md,
  },
  errorText: {
    ...typography.bodyRegular,
    color: colors.error,
  },
  forgotPassBtn: {
    alignSelf: 'flex-end',
    marginBottom: spacing.md,
  },
  forgotPassText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '600',
  },
  submitBtn: {
    marginTop: spacing.xs,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  footerText: {
    ...typography.bodyRegular,
    color: colors.textSecondary,
  },
  registerLink: {
    ...typography.bodyBold,
    color: colors.primary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  restoreModalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.xl,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 8,
  },
  restoreIconBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  restoreTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
    textAlign: 'center',
  },
  restoreSubtitle: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.md,
    lineHeight: 20,
  },
  restoreDaysBox: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: '#FECACA',
    borderRadius: borderRadius.lg,
    paddingVertical: 12,
    paddingHorizontal: 20,
    marginBottom: spacing.md,
    width: '100%',
  },
  restoreDaysNumber: {
    fontSize: 28,
    fontWeight: '900',
    color: colors.error,
  },
  restoreDaysLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.error,
    marginTop: 2,
  },
  restoreDesc: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: spacing.lg,
  },
  modalActionRow: {
    flexDirection: 'row',
    width: '100%',
  },
  otpPreviewBadge: {
    backgroundColor: '#ECFDF5',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    marginBottom: spacing.sm,
    alignSelf: 'center',
  },
  otpPreviewText: {
    fontSize: 12,
    color: '#065F46',
  },
  otpInput: {
    width: '100%',
    height: 52,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: borderRadius.md,
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 6,
    color: '#0F172A',
    marginBottom: spacing.xs,
  },
  otpNoticeSmall: {
    fontSize: 11,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 16,
    marginBottom: spacing.xs,
  },
  restorePromptQuestionBox: {
    backgroundColor: '#F1F5F9',
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    width: '100%',
    marginBottom: spacing.md,
  },
  restorePromptQuestionText: {
    fontSize: 13,
    color: colors.textPrimary,
    lineHeight: 18,
    marginBottom: 4,
  },
  restorePromptNotice: {
    fontSize: 11,
    color: colors.textSecondary,
    lineHeight: 16,
  },
  resendOtpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
    marginTop: 4,
  },
  resendOtpLink: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
});
