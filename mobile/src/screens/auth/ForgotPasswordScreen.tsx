import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  Alert,
  TextInput,
} from 'react-native';
import { authService } from '../../api/auth.service';
import { Button } from '../../components/common/Button';
import { InputField } from '../../components/common/InputField';
import { colors, typography, spacing, borderRadius } from '../../theme';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AuthStackParamList } from '../../types';

import { AppIcon } from '../../components/common/AppIcon';
type Props = NativeStackScreenProps<AuthStackParamList, 'ForgotPassword'>;

export const ForgotPasswordScreen: React.FC<Props> = ({ navigation }) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [previewOtp, setPreviewOtp] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [countdown, setCountdown] = useState(0);
  const otpInputRef = useRef<any>(null);
  const [isOtpFocused, setIsOtpFocused] = useState(false);

  useEffect(() => {
    let timer: any;
    if (step === 2 && countdown > 0) {
      timer = setInterval(() => {
        setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [step, countdown]);

  useEffect(() => {
    if (step === 2) {
      const timer = setTimeout(() => {
        otpInputRef.current?.focus();
      }, 200);
      return () => clearTimeout(timer);
    } else {
      setIsOtpFocused(false);
    }
  }, [step]);

  const handleSendOtp = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setErrorMsg('Vui lòng nhập email tài khoản của bạn.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Địa chỉ Email không đúng định dạng.');
      return;
    }
    setErrorMsg('');
    setLoading(true);
    try {
      await authService.forgotPassword(trimmedEmail);
      setPreviewOtp('');
      setOtpCode('');
      setCountdown(60);
      setStep(2);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Email này chưa được đăng ký tài khoản trên hệ thống.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (otpCode.length !== 6) {
      setErrorMsg('Vui lòng nhập đúng 6 chữ số mã OTP.');
      return;
    }
    setErrorMsg('');
    setLoading(true);
    try {
      await authService.verifyForgotPasswordOtp(email.trim(), otpCode.trim());
      setStep(3);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Mã OTP không đúng hoặc đã hết hạn.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!newPassword || newPassword.length < 8) {
      setErrorMsg('Mật khẩu mới phải có ít nhất 8 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Mật khẩu xác nhận không trùng khớp.');
      return;
    }
    setErrorMsg('');
    setLoading(true);
    try {
      await authService.resetPassword(email.trim(), otpCode.trim(), newPassword);
      Alert.alert('Thành công', 'Đổi mật khẩu thành công! Vui lòng đăng nhập lại.', [
        { text: 'Đăng nhập', onPress: () => navigation.navigate('Login') },
      ]);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Đặt lại mật khẩu thất bại.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.backText}>‹ Quay lại Đăng nhập</Text>
        </TouchableOpacity>

        <View style={styles.cardForm}>
          <Text style={styles.formTitle}>Khôi phục Mật Khẩu</Text>
          <Text style={styles.formSubtitle}>
            {step === 1 && 'Bước 1: Nhập email để nhận mã xác thực OTP 6 chữ số.'}
            {step === 2 && 'Bước 2: Nhập mã OTP đã được gửi đến email.'}
            {step === 3 && 'Bước 3: Đặt mật khẩu mới cho tài khoản của bạn.'}
          </Text>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}><AppIcon name="alert-outline" color="#D97706" /> {errorMsg}</Text>
            </View>
          ) : null}

          {step === 1 && (
            <View>
              <InputField
                label="Email đăng ký *"
                placeholder="VD: nguyenvana@gmail.com"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
              />
              <Button
                title="Gửi mã OTP xác thực"
                onPress={handleSendOtp}
                loading={loading}
                style={styles.submitBtn}
              />
            </View>
          )}

          {step === 2 && (
            <View>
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

              <Button
                title="Xác thực OTP"
                onPress={handleVerifyOtp}
                loading={loading}
                style={styles.submitBtn}
              />

              <TouchableOpacity
                onPress={handleSendOtp}
                disabled={countdown > 0 || loading}
                style={{ alignItems: 'center', marginTop: 14, opacity: countdown > 0 || loading ? 0.55 : 1 }}
              >
                <Text style={{ fontSize: 13, fontWeight: '600', color: colors.primary }}>
                  {countdown > 0 ? `Gửi lại mã OTP sau ${countdown}s` : 'Gửi lại mã OTP'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {step === 3 && (
            <View>
              <InputField
                label="Mật khẩu mới *"
                placeholder="Tối thiểu 8 ký tự"
                value={newPassword}
                onChangeText={setNewPassword}
                isPassword
              />

              <InputField
                label="Xác nhận mật khẩu mới *"
                placeholder="Nhập lại mật khẩu mới"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                isPassword
              />

              <Button
                title="Đặt lại mật khẩu"
                onPress={handleResetPassword}
                loading={loading}
                style={styles.submitBtn}
              />
            </View>
          )}
        </View>
      </ScrollView>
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
  otpBox: {
    backgroundColor: colors.primaryLight,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    marginBottom: spacing.md,
    alignItems: 'center',
  },
  otpText: {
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
  submitBtn: {
    marginTop: spacing.md,
  },
});
