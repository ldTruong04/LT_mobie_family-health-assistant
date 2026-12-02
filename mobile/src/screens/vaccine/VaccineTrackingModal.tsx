import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AppIcon } from '../../components/common/AppIcon';

export interface TrackingDisease {
  /** Khóa so khớp (tên bệnh viết thường). */
  key: string;
  /** Tên hiển thị. */
  label: string;
  /** Mô tả ngắn: nhóm tuổi, số mũi. */
  hint?: string;
}

interface Props {
  visible: boolean;
  memberName?: string;
  diseases: TrackingDisease[];
  hiddenDiseases: string[];
  /** Mở ngay sau khi vừa tạo hồ sơ tiêm chủng. */
  isFirstSetup?: boolean;
  onClose: () => void;
  onSave: (hiddenDiseases: string[]) => Promise<void>;
}

/** Hộp thoại cho người dùng tích chọn các bệnh (mũi tiêm mặc định) muốn theo dõi. */
export const VaccineTrackingModal: React.FC<Props> = ({
  visible,
  memberName,
  diseases,
  hiddenDiseases,
  isFirstSetup,
  onClose,
  onSave,
}) => {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const hidden = new Set(hiddenDiseases);
    setSelected(new Set(diseases.filter((d) => !hidden.has(d.key)).map((d) => d.key)));
  }, [visible, diseases, hiddenDiseases]);

  const allSelected = diseases.length > 0 && selected.size === diseases.length;
  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(diseases.map((d) => d.key)));

  const summary = useMemo(() => `Đang chọn ${selected.size}/${diseases.length} bệnh`, [selected.size, diseases.length]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(diseases.filter((d) => !selected.has(d.key)).map((d) => d.key));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Tùy chỉnh mũi tiêm theo dõi</Text>
              <Text style={styles.subtitle}>
                {isFirstSetup
                  ? `Hồ sơ tiêm chủng của ${memberName || 'thành viên'} đã được tạo. Hãy chọn các mũi tiêm muốn theo dõi và nhận nhắc lịch.`
                  : 'Bỏ chọn các bệnh không cần theo dõi. Dữ liệu mũi đã tiêm vẫn được giữ nguyên.'}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <AppIcon name="close" size={22} color="#64748B" standalone />
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.selectAllRow} onPress={toggleAll} activeOpacity={0.7}>
            <View style={[styles.checkbox, allSelected && styles.checkboxOn]}>
              {allSelected && <AppIcon name="check" size={14} color="#FFFFFF" standalone />}
            </View>
            <Text style={styles.selectAllText}>Chọn tất cả</Text>
            <Text style={styles.countText}>{summary}</Text>
          </TouchableOpacity>

          <ScrollView style={styles.list} contentContainerStyle={{ paddingBottom: 8 }}>
            {diseases.map((d) => {
              const on = selected.has(d.key);
              return (
                <TouchableOpacity key={d.key} style={styles.row} onPress={() => toggle(d.key)} activeOpacity={0.7}>
                  <View style={[styles.checkbox, on && styles.checkboxOn]}>
                    {on && <AppIcon name="check" size={14} color="#FFFFFF" standalone />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowLabel}>{d.label}</Text>
                    {d.hint ? <Text style={styles.rowHint}>{d.hint}</Text> : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.actions}>
            <TouchableOpacity style={styles.btnCancel} onPress={onClose} disabled={saving}>
              <Text style={styles.btnCancelText}>{isFirstSetup ? 'Để sau' : 'Hủy'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.btnSave} onPress={handleSave} disabled={saving}>
              {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.btnSaveText}>Lưu lựa chọn</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  card: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 20,
    maxHeight: '88%',
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 12 },
  title: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  subtitle: { fontSize: 13, color: '#475569', marginTop: 4, lineHeight: 18 },
  selectAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  selectAllText: { flex: 1, fontSize: 14, fontWeight: '700', color: '#0F766E' },
  countText: { fontSize: 12, color: '#64748B' },
  list: { marginTop: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  rowLabel: { fontSize: 14, fontWeight: '600', color: '#0F172A' },
  rowHint: { fontSize: 12, color: '#64748B', marginTop: 2 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: '#0D9488', borderColor: '#0D9488' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  btnCancel: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
  },
  btnCancelText: { fontSize: 14, fontWeight: '600', color: '#475569' },
  btnSave: { flex: 2, paddingVertical: 12, borderRadius: 10, backgroundColor: '#0D9488', alignItems: 'center' },
  btnSaveText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
});
