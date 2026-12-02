import React, { Component, ErrorInfo, ReactNode } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  handleReload = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.reload();
    } else {
      this.setState({ hasError: false, error: null });
    }
  };

  render() {
    if (this.state.hasError) {
      if (Platform.OS === 'web') {
        const errorMsg =
          this.state.error?.message ||
          (typeof this.state.error === 'string'
            ? this.state.error
            : 'Ứng dụng gặp gián đoạn tạm thời khi tải lại giao diện.');

        return (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '100%',
              width: '100%',
              backgroundColor: '#F8FAFC',
              padding: '24px',
              boxSizing: 'border-box',
              fontFamily: 'system-ui, -apple-system, sans-serif',
            }}
          >
            <div
              style={{
                backgroundColor: '#FFFFFF',
                borderRadius: '20px',
                padding: '24px',
                maxWidth: '420px',
                width: '100%',
                textAlign: 'center',
                boxShadow: '0 4px 16px rgba(0,0,0,0.08)',
                border: '1px solid #E2E8F0',
                boxSizing: 'border-box',
              }}
            >
              <div style={{ fontSize: '48px', marginBottom: '12px' }}>⚠️</div>
              <h3
                style={{
                  fontSize: '18px',
                  fontWeight: '700',
                  color: '#0F172A',
                  margin: '0 0 8px 0',
                }}
              >
                {this.props.fallbackTitle || 'Đã xảy ra sự cố hiển thị'}
              </h3>
              <p
                style={{
                  fontSize: '13px',
                  color: '#64748B',
                  margin: '0 0 20px 0',
                  lineHeight: '1.5',
                  wordBreak: 'break-word',
                }}
              >
                {errorMsg}
              </p>
              <div
                style={{
                  display: 'flex',
                  gap: '12px',
                  justifyContent: 'center',
                  flexWrap: 'wrap',
                }}
              >
                <button
                  type="button"
                  onClick={this.handleReset}
                  style={{
                    backgroundColor: '#0D9488',
                    color: '#FFFFFF',
                    border: 'none',
                    padding: '10px 20px',
                    borderRadius: '10px',
                    fontWeight: '600',
                    fontSize: '14px',
                    cursor: 'pointer',
                  }}
                >
                  Thử lại ngay
                </button>
                <button
                  type="button"
                  onClick={this.handleReload}
                  style={{
                    backgroundColor: '#F1F5F9',
                    color: '#334155',
                    border: 'none',
                    padding: '10px 16px',
                    borderRadius: '10px',
                    fontWeight: '600',
                    fontSize: '14px',
                    cursor: 'pointer',
                  }}
                >
                  🔄 Tải lại trang
                </button>
              </div>
            </div>
          </div>
        );
      }

      return (
        <View style={styles.container}>
          <View style={styles.card}>
            <Text style={styles.icon}>⚠️</Text>
            <Text style={styles.title}>
              {this.props.fallbackTitle || 'Đã xảy ra sự cố hiển thị'}
            </Text>
            <Text style={styles.message}>
              {this.state.error?.message || 'Ứng dụng gặp gián đoạn tạm thời khi tải lại giao diện.'}
            </Text>
            <View style={styles.btnRow}>
              <TouchableOpacity style={styles.retryBtn} onPress={this.handleReset} activeOpacity={0.8}>
                <Text style={styles.retryBtnText}>Thử lại ngay</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    maxWidth: 400,
    width: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4,
  },
  icon: {
    fontSize: 48,
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 8,
    textAlign: 'center',
  },
  message: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 20,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 12,
  },
  retryBtn: {
    backgroundColor: '#0D9488',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  reloadBtn: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
  },
  reloadBtnText: {
    color: '#334155',
    fontWeight: '600',
    fontSize: 14,
  },
});

