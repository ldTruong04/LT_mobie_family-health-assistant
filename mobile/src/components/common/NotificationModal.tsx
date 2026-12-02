import React, { useState, useEffect, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TouchableWithoutFeedback,
  ActivityIndicator,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Linking,
  Platform,
} from 'react-native';
import { useNotifications, NotificationCategory, AppNotification } from '../../context/NotificationContext';
import { navigate } from '../../navigation/navigationRef';
import { colors, typography, spacing, borderRadius, shadows } from '../../theme';
import { formatDateVN } from '../../utils/datetime';

import { AppIcon, withIcons } from './AppIcon';
const cleanDisplayTime = (label?: string): string => {
  if (!label) return '';
  let cleaned = String(label).trim();
  // Thay thế chuỗi ISO timestamp thành định dạng ngày VN: 2026-11-06T00:00:00.000Z -> 06/11/2026
  cleaned = cleaned.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})/g, (iso) => {
    return formatDateVN(iso);
  });
  // Xóa đuôi Z lẻ ở giờ như 08:00Z -> 08:00
  cleaned = cleaned.replace(/(\b\d{1,2}:\d{2})Z\b/gi, '$1');
  cleaned = cleaned.replace(/Z$/i, '');
  return cleaned;
};

const cleanDisplayText = (text?: string): string => {
  if (!text) return '';
  return text.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})/g, (iso) => {
    return formatDateVN(iso);
  }).replace(/(\b\d{1,2}:\d{2})Z\b/gi, '$1');
};

export const NotificationModal: React.FC = () => {
  const {
    notifications,
    unreadCount,
    showModal,
    closeModal,
    activeCategory,
    setActiveCategory,
    markAsRead,
    markAllAsRead,
    completeReminderNotif,
    dismissNotification,
  } = useNotifications();

  // Phân trang danh sách thông báo: 10 cái đầu tiên, vuốt xuống tải tiếp 10 cái
  const PAGE_SIZE = 10;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);

  const filteredNotifications = notifications.filter((n) => {
    if (activeCategory === 'all') return true;
    return n.category === activeCategory;
  });

  // Reset về 10 khi mở modal hoặc đổi danh mục
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [showModal, activeCategory]);

  const displayedNotifications = useMemo(() => {
    return filteredNotifications.slice(0, visibleCount);
  }, [filteredNotifications, visibleCount]);

  const handleLoadMore = () => {
    if (loadingMore) return;
    if (visibleCount < filteredNotifications.length) {
      setLoadingMore(true);
      setTimeout(() => {
        setVisibleCount((prev) => prev + PAGE_SIZE);
        setLoadingMore(false);
      }, 250);
    }
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
    const isCloseToBottom = layoutMeasurement.height + contentOffset.y >= contentSize.height - 40;
    if (isCloseToBottom) {
      handleLoadMore();
    }
  };

  const handleNotificationPress = (item: AppNotification) => {
    markAsRead(item.id);
    closeModal();

    if (item.type === 'sos_emergency' || item.data?.mapUrl) {
      if (item.data?.mapUrl) {
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          window.open(item.data.mapUrl, '_blank');
        } else {
          Linking.openURL(item.data.mapUrl).catch(() => {});
        }
      }
      return;
    }

    if (item.type === 'vaccine_schedule') {
      navigate('VaccineSchedule');
    } else if (item.type === 'vitals_warning') {
      navigate('VitalsTab');
    } else if (item.type === 'new_member' || item.type === 'group_info') {
      navigate('ProfileTab');
    } else if (item.type === 'treatment_roadmap') {
      navigate('RemindersTab', { stream: 'treatment' });
    } else if (item.type === 'reminder_due') {
      navigate('RemindersTab', { stream: 'daily' });
    } else if (item.type === 'medical_exam') {
      navigate('RecordsTab');
    } else if (item.category === 'medical') {
      navigate('RecordsTab');
    } else if (item.category === 'group') {
      navigate('ProfileTab');
    } else if (item.category === 'reminders') {
      navigate('RemindersTab', { stream: 'daily' });
    } else {
      navigate('HomeTab');
    }
  };

  const getAvatarBgColor = (category: string) => {
    switch (category) {
      case 'medical':
        return '#0284C7';
      case 'group':
        return '#8B5CF6';
      case 'reminders':
        return '#10B981';
      default:
        return colors.primary;
    }
  };

  return (
    <Modal visible={showModal} transparent animationType="slide" onRequestClose={closeModal}>
      <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={closeModal}>
        <TouchableWithoutFeedback>
          <View style={styles.modalSheet}>
            {/* Header */}
            <View style={styles.modalHeader}>
              <View style={styles.titleRow}>
                <Text style={styles.modalTitle}>Thông báo</Text>
                {unreadCount > 0 ? (
                  <View style={styles.unreadBadge}>
                    <Text style={styles.unreadBadgeText}>{unreadCount} chưa đọc</Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.headerRightActions}>
                {unreadCount > 0 ? (
                  <TouchableOpacity onPress={markAllAsRead} style={styles.markAllBtn}>
                    <Text style={styles.markAllText}>Đánh dấu đã đọc</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity onPress={closeModal} style={styles.closeBtn}>
                  <AppIcon name="close" style={styles.closeText} standalone />
                </TouchableOpacity>
              </View>
            </View>

            {/* Filter Tabs */}
            <View style={styles.filterBar}>
              {[
                { key: 'all' as NotificationCategory, label: 'Tất cả' },
                { key: 'reminders' as NotificationCategory, label: 'Lịch nhắc' },
                { key: 'medical' as NotificationCategory, label: 'Lịch khám' },
                { key: 'group' as NotificationCategory, label: 'Nhóm' },
              ].map((tab) => (
                <TouchableOpacity
                  key={tab.key}
                  style={[styles.filterChip, activeCategory === tab.key && styles.filterChipActive]}
                  onPress={() => setActiveCategory(tab.key)}
                >
                  <Text style={[styles.filterChipText, activeCategory === tab.key && styles.filterChipTextActive]}>
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* List Content */}
            <ScrollView
              style={styles.scrollBody}
              contentContainerStyle={styles.scrollContent}
              onScroll={handleScroll}
              scrollEventThrottle={16}
            >
              {filteredNotifications.length === 0 ? (
                <View style={styles.emptyContainer}>
                  <Text style={styles.emptyTitle}>Không có thông báo nào</Text>
                  <Text style={styles.emptySub}>Các lịch nhắc chưa xác nhận, lịch khám và thông báo mới sẽ xuất hiện ở đây.</Text>
                </View>
              ) : (
                <>
                  {displayedNotifications.map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      style={[styles.notifCard, !item.isRead && styles.notifCardUnread]}
                      onPress={() => handleNotificationPress(item)}
                      activeOpacity={0.8}
                    >
                      {!item.isRead ? <View style={styles.unreadDot} /> : null}

                      {/* Avatar Circle ở góc trái */}
                      <View style={[styles.avatarCircle, { backgroundColor: getAvatarBgColor(item.category) }]}>
                        <Text style={styles.avatarInitial}>
                          {item.memberName ? item.memberName.trim().charAt(0).toUpperCase() : 'G'}
                        </Text>
                      </View>

                      <View style={styles.notifMainContent}>
                        <View style={styles.notifTopRow}>
                          <Text style={[styles.notifTitle, !item.isRead && styles.notifTitleBold]} numberOfLines={1}>
                            {withIcons(item.title)}
                          </Text>
                          <Text style={styles.timeLabel}>{cleanDisplayTime(item.timeLabel)}</Text>
                        </View>

                        <Text style={styles.notifDesc} numberOfLines={2}>
                          {withIcons(cleanDisplayText(item.description))}
                        </Text>

                        <View style={styles.notifActionsRow}>
                          {item.type === 'vaccine_schedule' ? (
                            <TouchableOpacity
                              style={styles.completeNotifBtn}
                              onPress={() => {
                                markAsRead(item.id);
                                closeModal();
                                navigate('VaccineSchedule');
                              }}
                            >
                              <Text style={styles.completeNotifBtnText}><AppIcon name="needle" /> Xem sổ tiêm chủng</Text>
                            </TouchableOpacity>
                          ) : null}

                          {item.type === 'new_member' || item.type === 'group_info' ? (
                            <TouchableOpacity
                              style={styles.completeNotifBtn}
                              onPress={() => {
                                markAsRead(item.id);
                                closeModal();
                                navigate('ProfileTab');
                              }}
                            >
                              <Text style={styles.completeNotifBtnText}><AppIcon name="account-group-outline" /> Xem gia đình</Text>
                            </TouchableOpacity>
                          ) : null}

                          {item.type === 'reminder_due' && item.data?.reminderId ? (
                            <TouchableOpacity
                              style={styles.completeNotifBtn}
                              onPress={() => {
                                completeReminderNotif(item.id, item.data.reminderId, item.data.scheduledTime, 'completed');
                              }}
                            >
                              <Text style={styles.completeNotifBtnText}><AppIcon name="check" /> Hoàn thành</Text>
                            </TouchableOpacity>
                          ) : null}

                          <TouchableOpacity
                            style={styles.dismissNotifBtn}
                            onPress={() => {
                              if (item.type === 'reminder_due' && item.data?.reminderId) {
                                completeReminderNotif(item.id, item.data.reminderId, item.data.scheduledTime, 'skipped');
                                return;
                              }
                              dismissNotification(item.id);
                            }}
                          >
                            <Text style={styles.dismissNotifBtnText}><AppIcon name="close" /> Bỏ qua</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    </TouchableOpacity>
                  ))}

                  {loadingMore ? (
                    <View style={styles.loadMoreContainer}>
                      <ActivityIndicator size="small" color={colors.primary} />
                      <Text style={styles.loadMoreText}>Đang tải thêm 10 thông báo...</Text>
                    </View>
                  ) : null}

                  {filteredNotifications.length > PAGE_SIZE && visibleCount < filteredNotifications.length ? (
                    <TouchableOpacity
                      style={styles.loadMoreBtn}
                      onPress={handleLoadMore}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.loadMoreBtnText}>
                        Vuốt hoặc chạm để tải tiếp 10 thông báo ({filteredNotifications.length - visibleCount} còn lại)
                      </Text>
                    </TouchableOpacity>
                  ) : null}

                  {filteredNotifications.length > PAGE_SIZE && visibleCount >= filteredNotifications.length ? (
                    <View style={styles.endOfListContainer}>
                      <Text style={styles.endOfListText}>
                        <AppIcon name="check" /> Đã hiển thị tất cả {filteredNotifications.length} thông báo
                      </Text>
                    </View>
                  ) : null}
                </>
              )}
            </ScrollView>
          </View>
        </TouchableWithoutFeedback>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '85%',
    minHeight: 400,
    overflow: 'hidden',
    ...shadows.medium,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalTitle: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  unreadBadge: {
    backgroundColor: colors.statusDanger,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
    marginLeft: spacing.xs,
  },
  unreadBadgeText: {
    color: colors.textInverted,
    fontSize: 11,
    fontWeight: '700',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  markAllBtn: {
    marginRight: spacing.sm,
  },
  markAllText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '600',
  },
  closeBtn: {
    padding: spacing.xs,
  },
  closeText: {
    fontSize: 18,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  filterBar: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 4,
    backgroundColor: colors.surfaceSecondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  filterChip: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.full,
    marginRight: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  filterChipText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  scrollBody: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.md,
  },
  emptyContainer: {
    padding: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  emptySub: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  notifCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    marginBottom: spacing.xs + 2,
    borderWidth: 1,
    borderColor: colors.border,
    position: 'relative',
    ...shadows.soft,
  },
  notifCardUnread: {
    backgroundColor: colors.primaryLight + '30',
    borderColor: colors.primary + '40',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
    position: 'absolute',
    top: 12,
    left: 8,
  },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  avatarInitial: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  notifMainContent: {
    flex: 1,
  },
  notifTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  notifTitle: {
    ...typography.bodyRegular,
    color: colors.textPrimary,
    flex: 1,
    marginRight: spacing.xs,
  },
  notifTitleBold: {
    ...typography.bodyBold,
    color: colors.primaryDark,
  },
  timeLabel: {
    ...typography.caption,
    color: colors.textMuted,
    fontSize: 11,
  },
  notifDesc: {
    ...typography.caption,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  notifActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: spacing.xs + 2,
  },
  completeNotifBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: borderRadius.md,
    marginRight: spacing.xs,
  },
  completeNotifBtnText: {
    color: colors.textInverted,
    fontSize: 11,
    fontWeight: '700',
  },
  dismissNotifBtn: {
    backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dismissNotifBtnText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  loadMoreContainer: {
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadMoreText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  loadMoreBtn: {
    paddingVertical: 10,
    marginVertical: 10,
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  loadMoreBtnText: {
    fontSize: 12,
    color: colors.primaryDark,
    fontWeight: '600',
  },
  endOfListContainer: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endOfListText: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '500',
  },
});
