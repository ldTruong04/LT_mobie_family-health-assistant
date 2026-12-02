import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  Modal,
  TextInput,
} from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { authService } from '../../api/auth.service';
import { Button } from '../../components/common/Button';
import { InputField } from '../../components/common/InputField';
import { colors, typography, spacing, borderRadius, shadows } from '../../theme';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AuthStackParamList } from '../../types';

import { AppIcon } from '../../components/common/AppIcon';
type Props = NativeStackScreenProps<AuthStackParamList, 'Register'>;

export const RegisterScreen: React.FC<Props> = ({ navigation }) => {
  const { refreshProfile, loginWithResponse } = useAuth();
  const { showSuccess, showError } = useToast();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // OTP Modal State
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [previewOtp, setPreviewOtp] = useState('');
  const [countdown, setCountdown] = useState(60);
  const otpInputRef = useRef<any>(null);
  const [isOtpFocused, setIsOtpFocused] = useState(false);

  useEffect(() => {
    let timer: any;
    if (showOtpModal && countdown > 0) {
      timer = setInterval(() => {
        setCountdown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [showOtpModal, countdown]);

  useEffect(() => {
    if (showOtpModal) {
      const timer = setTimeout(() => {
        otpInputRef.current?.focus();
      }, 200);
      return () => clearTimeout(timer);
    } else {
      setIsOtpFocused(false);
    }
  }, [showOtpModal]);

  const handleRegister = async () => {
    if (loading) return;
    if (!fullName.trim()) {
      showError('Vui lòng nhập họ và tên.');
      return;
    }
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      showError('Vui lòng nhập địa chỉ Email.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      showError('Địa chỉ Email không đúng định dạng.');
      return;
    }
    const trimmedPhone = phone.trim().replace(/[\s.-]/g, '');
    if (trimmedPhone && !/^\+?[0-9]{8,15}$/.test(trimmedPhone)) {
      showError('Số điện thoại không hợp lệ (cần từ 8-15 chữ số).');
      return;
    }
    if (!password) {
      showError('Vui lòng nhập mật khẩu.');
      return;
    }
    if (password.length < 8) {
      showError('Mật khẩu phải chứa ít nhất 8 ký tự.');
      return;
    }
    if (password !== confirmPassword) {
      showError('Xác nhận mật khẩu không trùng khớp.');
      return;
    }

    setErrorMsg('');
    setLoading(true);
    try {
      const res = await authService.register({
        fullName: fullName.trim(),
        email: trimmedEmail.toLowerCase(),
        phone: trimmedPhone || undefined,
        password,
      });

      // Bắt buộc mở bảng nhập mã OTP gửi về Gmail để xác thực email trước khi hoàn tất đăng ký
      setPreviewOtp('');
      setOtpCode('');
      setCountdown(60);
      setShowOtpModal(true);
      showSuccess(res.message || `Mã xác thực OTP 6 chữ số đã được gửi tới email ${trimmedEmail.toLowerCase()}. Vui lòng kiểm tra hộp thư Gmail!`);
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Đăng ký thất bại. Email/Số điện thoại có thể đã được sử dụng.';
      setErrorMsg(msg);
      showError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (codeToVerify?: string) => {
    if (otpLoading) return;
    const code = codeToVerify || otpCode;
    if (code.length !== 6) {
      showError('Vui lòng nhập đủ 6 chữ số OTP');
      return;
    }
    setOtpLoading(true);
    try {
      const targetAccount = email.trim().toLowerCase() || phone.trim();
      const res = await authService.verifyRegisterOtp(targetAccount, code);
      setShowOtpModal(false);
      showSuccess('Đăng ký và kích hoạt tài khoản thành công! Chào mừng bạn.');
      await loginWithResponse(res);
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Mã OTP không hợp lệ hoặc đã hết hạn');
    } finally {
      setOtpLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (countdown > 0) return;
    try {
      const targetAccount = email.trim().toLowerCase();
      await authService.forgotPassword(targetAccount, 'register_resend');
      setPreviewOtp('');
      setCountdown(60);
      showSuccess(`Đã gửi lại mã OTP mới tới email ${targetAccount}!`);
    } catch (err: any) {
      showError(err?.response?.data?.message || 'Không thể gửi lại mã OTP');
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
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.backText}>‹ Quay lại Đăng nhập</Text>
        </TouchableOpacity>

        <View style={styles.cardForm}>
          <Text style={styles.formTitle}>Tạo tài khoản mới</Text>
          <Text style={styles.formSubtitle}>Bắt đầu chăm sóc sức khỏe cho bản thân và gia đình</Text>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}><AppIcon name="alert-outline" color="#D97706" /> {errorMsg}</Text>
            </View>
          ) : null}

          <InputField
            label="Họ và tên *"
            placeholder="VD: Nguyễn Văn A"
            value={fullName}
            onChangeText={setFullName}
          />

          <InputField
            label="Email *"
            placeholder="VD: nguyenvana@gmail.com"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />

          <InputField
            label="Số điện thoại (tùy chọn)"
            placeholder="VD: 0912345678 (không bắt buộc)"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
          />

          <InputField
            label="Mật khẩu *"
            placeholder="Tối thiểu 8 ký tự"
            value={password}
            onChangeText={setPassword}
            isPassword
          />

          <InputField
            label="Xác nhận mật khẩu *"
            placeholder="Nhập lại mật khẩu"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            isPassword
          />

          <Button
            title="Đăng ký tài khoản"
            onPress={handleRegister}
            loading={loading}
            style={styles.submitBtn}
          />
        </View>
      </ScrollView>

      {/* OTP Verification Modal */}
      <Modal visible={showOtpModal} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, shadows.medium]}>
            <Text style={styles.modalTitle}>Xác thực mã OTP qua Email</Text>
            <Text style={styles.modalSub}>
              Mã OTP 6 chữ số đã được gửi đến hộp thư <Text style={{ fontWeight: '700', color: colors.primary }}>{email.trim().toLowerCase()}</Text>. Vui lòng kiểm tra Gmail (cả mục Thư rác/Spam) và nhập mã để kích hoạt tài khoản.
            </Text>

            {/* 6 Ô nhập mã OTP trực tiếp (nhập thẳng vào 6 ô) */}
            <TouchableOpacity
              activeOpacity={1}
              onPress={() => otpInputRef.current?.focus()}
              style={styles.otpBoxesRow}
            >
              {[0, 1, 2, 3, 4, 5].map((index) => {
                const digit = otpCode[index] || '';
                const isFocused =
                  isOtpFocused &&
                  (otpCode.length === index || (otpCode.length === 6 && index === 5));
                return (
                  <View
                    key={index}
                    style={[
                      styles.otpBoxCell,
                      digit ? styles.otpBoxCellFilled : null,
                      isFocused ? styles.otpBoxCellFocused : null,
                    ]}
                  >
                    <Text style={styles.otpDigitText}>{digit}</Text>
                    {isFocused && !digit && <View style={styles.cursorBlink} />}
                  </View>
                );
              })}

              {/* TextInput ẩn bắt phím số & auto-fill khi gõ thẳng vào 6 ô */}
              <TextInput
                ref={otpInputRef}
                value={otpCode}
                onChangeText={(val) => {
                  const cleaned = val.replace(/[^0-9]/g, '').slice(0, 6);
                  setOtpCode(cleaned);
                  if (cleaned.length === 6) {
                    handleVerifyOtp(cleaned);
                  }
                }}
                onFocus={() => setIsOtpFocused(true)}
                onBlur={() => setIsOtpFocused(false)}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="sms-otp"
                maxLength={6}
                style={styles.hiddenOtpInput}
              />
            </TouchableOpacity>

            <Text style={styles.otpHintText}>Chạm vào các ô trên để nhập hoặc dán mã OTP 6 số</Text>

            <View style={styles.resendRow}>
              <TouchableOpacity
                disabled={countdown > 0}
                onPress={handleResendOtp}
              >
                <Text
                  style={[
                    styles.resendText,
                    countdown > 0 ? styles.resendDisabled : styles.resendActive,
                  ]}
                >
                  {countdown > 0
                    ? `⏱️ Gửi lại mã sau ${countdown}s`
                    : <><AppIcon name="refresh" />{" Gửi lại mã OTP"}</>}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.modalActions}>
              <Button
                title="Hủy"
                variant="outline"
                onPress={() => setShowOtpModal(false)}
                style={{ flex: 1, marginRight: spacing.xs }}
              />
              <Button
                title="Xác nhận"
                onPress={() => handleVerifyOtp()}
                loading={otpLoading}
                style={{ flex: 1, marginLeft: spacing.xs }}
              />
            </View>
          </View>
        </View>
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
    padding: spacing.lg,
    justifyContent: 'center',
  },
  backBtn: {
    marginBottom: spacing.md,
  },
  backText: {
    ...typography.bodyBold,
    color: colors.primary,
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
  },
  formSubtitle: {
    ...typography.bodyRegular,
    color: colors.textSecondary,
    marginBottom: spacing.md,
    marginTop: spacing.xs,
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
  submitBtn: {
    marginTop: spacing.md,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: spacing.md,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
  },
  modalTitle: {
    ...typography.h3,
    color: colors.primary,
    textAlign: 'center',
  },
  modalSub: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
    marginVertical: spacing.xs,
    marginBottom: spacing.md,
  },
  otpPreviewBox: {
    backgroundColor: colors.primaryLight,
    padding: spacing.xs + 4,
    borderRadius: borderRadius.md,
    marginBottom: spacing.md,
    alignItems: 'center',
  },
  otpPreviewText: {
    ...typography.bodyBold,
    color: colors.primaryDark,
  },
  otpBoxesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: spacing.md,
    position: 'relative',
  },
  otpBoxCell: {
    width: 45,
    height: 52,
    borderRadius: borderRadius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpBoxCellFilled: {
    borderColor: colors.primary,
    backgroundColor: '#E8F5E9',
  },
  otpBoxCellFocused: {
    borderColor: colors.primary,
    borderWidth: 2,
    backgroundColor: '#FFFFFF',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  otpDigitText: {
    ...typography.h2,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  cursorBlink: {
    position: 'absolute',
    width: 2,
    height: 22,
    backgroundColor: colors.primary,
    borderRadius: 1,
  },
  hiddenOtpInput: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.01,
    color: 'transparent',
  },
  otpHintText: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  modalActions: {
    flexDirection: 'row',
    marginTop: spacing.md,
  },
  resendRow: {
    alignItems: 'center',
    marginVertical: spacing.xs,
  },
  resendText: {
    ...typography.caption,
    fontWeight: '600',
    paddingVertical: spacing.xs,
  },
  resendActive: {
    color: colors.primary,
    textDecorationLine: 'underline',
  },
  resendDisabled: {
    color: colors.textSecondary,
  },
});
