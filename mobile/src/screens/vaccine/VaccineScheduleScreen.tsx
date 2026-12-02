import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Header } from '../../components/common/Header';
import { FamilyModal } from '../family/FamilyModal';
import { useFamily } from '../../context/FamilyContext';
import { RootStackParamList } from '../../types';
import { VaccineScheduleView } from './VaccineScheduleView';

type Props = NativeStackScreenProps<RootStackParamList, 'VaccineSchedule'>;

export const VaccineScheduleScreen: React.FC<Props> = ({ navigation }) => {
  const { activeMember, canOperateActiveMember } = useFamily();
  const [showFamilyModal, setShowFamilyModal] = useState(false);

  return (
    <View style={styles.container}>
      <Header
        title="Sổ tiêm chủng"
        showBack
        onBackPress={() => navigation.goBack()}
        showMemberSelector
        onMemberSelectorPress={() => setShowFamilyModal(true)}
      />

      <View style={styles.content}>
        <VaccineScheduleView
          memberId={activeMember?.memberId || ''}
          memberName={activeMember?.displayName || 'Thành viên'}
          canEdit={canOperateActiveMember}
        />
      </View>

      <FamilyModal visible={showFamilyModal} onClose={() => setShowFamilyModal(false)} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3F4F6',
  },
  content: {
    flex: 1,
  },
});
