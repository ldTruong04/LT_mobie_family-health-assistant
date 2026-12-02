import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Platform,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Header } from '../../components/common/Header';
import { useSeniorMode } from '../../context/SeniorModeContext';
import { useThemeMode } from '../../context/ThemeContext';
import { colors, typography, spacing, borderRadius, shadows } from '../../theme';
import { GUIDE_SECTIONS } from '../../data/userGuideData';

import { AppIcon } from '../../components/common/AppIcon';
export const UserGuideScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { scaleFont } = useSeniorMode();
  const { isDarkMode: rawDarkMode, colors: themeColors } = useThemeMode();
  const isDarkMode = Platform.OS !== 'web' && rawDarkMode;

  const [selectedSectionId, setSelectedSectionId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Lọc theo danh mục và từ khóa tìm kiếm
  const filteredSections = useMemo(() => {
    let list = GUIDE_SECTIONS;
    if (selectedSectionId !== 'all') {
      list = list.filter((s) => s.id === selectedSectionId);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((s) => {
        const inTitle = s.title.toLowerCase().includes(q);
        const inSummary = s.summary.toLowerCase().includes(q);
        const inSteps = s.steps.some(
          (step) =>
            step.title.toLowerCase().includes(q) || step.desc.toLowerCase().includes(q)
        );
        const inTips = s.tips ? s.tips.toLowerCase().includes(q) : false;
        return inTitle || inSummary || inSteps || inTips;
      });
    }
    return list;
  }, [selectedSectionId, searchQuery]);

  return (
    <View style={[styles.container, { backgroundColor: isDarkMode ? themeColors.background : '#F8FAFC' }]}>
      <Header
        title="Hướng dẫn sử dụng"
        showBack
        onBackPress={() => navigation.goBack()}
        showMemberSelector={false}
      />

      {/* Thanh tìm kiếm nhanh nội dung hướng dẫn */}
      <View style={[styles.searchContainer, { backgroundColor: isDarkMode ? themeColors.surface : '#FFFFFF' }]}>
        <View style={[styles.searchBox, { backgroundColor: isDarkMode ? '#1E293B' : '#F1F5F9' }]}>
          <AppIcon name="magnify" style={styles.searchIcon} standalone />
          <TextInput
            style={[styles.searchInput, { color: isDarkMode ? '#F8FAFC' : '#0F172A', fontSize: scaleFont(13.5) }]}
            placeholder="Tìm tính năng: đo sinh hiệu, đơn thuốc, lịch nhắc..."
            placeholderTextColor={isDarkMode ? '#64748B' : '#94A3B8'}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <AppIcon name="close" style={styles.clearIcon} standalone />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Thanh phân loại danh mục (Filter pills) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          <TouchableOpacity
            style={[
              styles.filterPill,
              selectedSectionId === 'all' && styles.filterPillActive,
              { borderColor: isDarkMode ? '#334155' : '#E2E8F0' },
            ]}
            onPress={() => setSelectedSectionId('all')}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.filterPillText,
                { fontSize: scaleFont(12) },
                selectedSectionId === 'all' && styles.filterPillTextActive,
              ]}
            >
              <AppIcon name="bookshelf" /> Tất cả ({GUIDE_SECTIONS.length} mục)
            </Text>
          </TouchableOpacity>

          {GUIDE_SECTIONS.map((sec) => {
            const isSelected = selectedSectionId === sec.id;
            return (
              <TouchableOpacity
                key={sec.id}
                style={[
                  styles.filterPill,
                  isSelected && { backgroundColor: sec.color, borderColor: sec.color },
                  !isSelected && { borderColor: isDarkMode ? '#334155' : '#E2E8F0' },
                ]}
                onPress={() => setSelectedSectionId(sec.id)}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    { fontSize: scaleFont(12) },
                    isSelected && styles.filterPillTextActive,
                  ]}
                >
                  {sec.icon} {sec.badge}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Nội dung danh sách hướng dẫn */}
      <ScrollView
        style={styles.scrollBody}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Banner Lưu ý vàng */}
        {!searchQuery && selectedSectionId === 'all' && (
          <View style={styles.introBanner}>
            <Text style={[styles.introTitle, { fontSize: scaleFont(14) }]}>
              <AppIcon name="lightbulb-on-outline" /> Quy tắc vàng khi sử dụng:
            </Text>
            <Text style={[styles.introText, { fontSize: scaleFont(12.5) }]}>
              Ứng dụng quản lý sức khỏe cho cả gia đình đa thế hệ. Trước khi ghi nhận chỉ số, thêm hồ sơ bệnh án hay đặt lịch nhắc, bạn hãy nhìn lên <Text style={{ fontWeight: '700', color: '#129477' }}>Thanh chọn thành viên</Text> ở đầu mỗi màn hình để chắc chắn đang chọn đúng người thân cần thao tác nhé!
            </Text>
          </View>
        )}

        {filteredSections.length === 0 ? (
          <View style={styles.emptyContainer}>
            <AppIcon name="magnify" style={styles.emptyIcon} standalone />
            <Text style={[styles.emptyTitle, { fontSize: scaleFont(15) }]}>Không tìm thấy nội dung hướng dẫn</Text>
            <Text style={[styles.emptyDesc, { fontSize: scaleFont(13) }]}>
              Hãy thử tìm kiếm với từ khóa khác như "sinh hiệu", "thuốc", "bệnh án", "bác sĩ"...
            </Text>
            <TouchableOpacity
              style={styles.clearSearchBtn}
              onPress={() => {
                setSearchQuery('');
                setSelectedSectionId('all');
              }}
            >
              <Text style={styles.clearSearchBtnText}>Xem tất cả hướng dẫn</Text>
            </TouchableOpacity>
          </View>
        ) : (
          filteredSections.map((section) => (
            <View
              key={section.id}
              style={[
                styles.sectionCard,
                { backgroundColor: isDarkMode ? themeColors.surface : '#FFFFFF' },
                shadows.soft,
              ]}
            >
              {/* Header của từng Section */}
              <View style={[styles.sectionHeader, { backgroundColor: isDarkMode ? '#1E293B' : section.bgColor }]}>
                <View style={[styles.sectionIconBox, { backgroundColor: section.color }]}>
                  <Text style={styles.sectionIcon}>{section.icon}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.badgeRow}>
                    <View style={[styles.badgePill, { backgroundColor: section.color }]}>
                      <Text style={styles.badgeText}>{section.badge}</Text>
                    </View>
                  </View>
                  <Text style={[styles.sectionTitle, { fontSize: scaleFont(15.5), color: section.color }]}>
                    {section.title}
                  </Text>
                  <Text style={[styles.sectionSummary, { fontSize: scaleFont(12), color: isDarkMode ? '#94A3B8' : '#475569' }]}>
                    {section.summary}
                  </Text>
                </View>
              </View>

              {/* Các bước chi tiết */}
              <View style={styles.stepsContainer}>
                {section.steps.map((step, idx) => (
                  <View key={idx} style={styles.stepItem}>
                    <View style={[styles.stepNumberCircle, { borderColor: section.color }]}>
                      <Text style={[styles.stepNumberText, { color: section.color, fontSize: scaleFont(11.5) }]}>
                        {idx + 1}
                      </Text>
                    </View>
                    <View style={styles.stepTextBox}>
                      <Text
                        style={[
                          styles.stepTitle,
                          { fontSize: scaleFont(14), color: isDarkMode ? '#F1F5F9' : '#0F172A' },
                        ]}
                      >
                        {step.title}
                      </Text>
                      <Text
                        style={[
                          styles.stepDesc,
                          { fontSize: scaleFont(12.5), color: isDarkMode ? '#94A3B8' : '#334155' },
                        ]}
                      >
                        {step.desc}
                      </Text>
                    </View>
                  </View>
                ))}

                {/* Mẹo / Tips nếu có */}
                {section.tips ? (
                  <View style={[styles.tipBox, { backgroundColor: isDarkMode ? '#1E293B' : '#FEF3C7' }]}>
                    <Text style={[styles.tipText, { fontSize: scaleFont(12), color: isDarkMode ? '#FDE68A' : '#92400E' }]}>
                      <AppIcon name="star-four-points-outline" /> {section.tips}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          ))
        )}

        <View style={styles.footerNote}>
          <Text style={[styles.footerNoteText, { fontSize: scaleFont(12) }]}>
            Family Health Assistant 4.0 · Trợ lý Sức khỏe Gia đình Đa thế hệ
          </Text>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchContainer: {
    paddingTop: 8,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  searchIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 0,
  },
  clearIcon: {
    fontSize: 14,
    color: '#94A3B8',
    paddingHorizontal: 4,
  },
  filterRow: {
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    marginRight: 8,
  },
  filterPillActive: {
    backgroundColor: '#129477',
    borderColor: '#129477',
  },
  filterPillText: {
    fontWeight: '600',
    color: '#475569',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  scrollBody: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  introBanner: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
  },
  introTitle: {
    fontWeight: '700',
    color: '#065F46',
    marginBottom: 4,
  },
  introText: {
    color: '#047857',
    lineHeight: 19,
  },
  sectionCard: {
    borderRadius: 14,
    marginBottom: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionHeader: {
    flexDirection: 'row',
    padding: 14,
    alignItems: 'center',
    gap: 12,
  },
  sectionIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionIcon: {
    fontSize: 22,
  },
  badgeRow: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  sectionTitle: {
    fontWeight: '700',
    lineHeight: 20,
  },
  sectionSummary: {
    marginTop: 2,
    lineHeight: 16,
  },
  stepsContainer: {
    padding: 14,
  },
  stepItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 14,
    gap: 10,
  },
  stepNumberCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNumberText: {
    fontWeight: '800',
  },
  stepTextBox: {
    flex: 1,
  },
  stepTitle: {
    fontWeight: '700',
    marginBottom: 2,
  },
  stepDesc: {
    lineHeight: 18,
  },
  tipBox: {
    marginTop: 4,
    padding: 10,
    borderRadius: 8,
  },
  tipText: {
    lineHeight: 17,
    fontWeight: '500',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: 12,
  },
  emptyTitle: {
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
  },
  emptyDesc: {
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 16,
  },
  clearSearchBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#129477',
    borderRadius: 10,
  },
  clearSearchBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  footerNote: {
    alignItems: 'center',
    marginTop: 12,
    paddingVertical: 12,
  },
  footerNoteText: {
    color: '#94A3B8',
    fontStyle: 'italic',
  },
});

