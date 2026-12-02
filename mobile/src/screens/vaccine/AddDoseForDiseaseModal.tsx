import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TouchableWithoutFeedback,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Alert,
  Platform,
  Switch,
} from 'react-native';
import { CalendarPicker } from '../../components/common/CalendarPicker';
import { vaccineService } from '../../api/vaccine.service';
import { confirmDialog } from '../../utils/confirmDialog';
import {
  addDaysIso,
  checkDoseInterval,
  ExistingDoseInfo,
  findVaccineIntervalRule,
  formatIntervalDays,
  getMinIntervalDays,
  getRecommendedIntervalDays,
  normalizeVaccineText,
} from './vaccineIntervalRules';

import { AppIcon, withIcons } from '../../components/common/AppIcon';
const showAppAlert = (title: string, message: string) => {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(`${title}\n${message}`);
  } else {
    Alert.alert(title, message);
  }
};

const formatVNDate = (value?: string): string => {
  if (!value) return '';
  const clean = value.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return value;
};

export interface VaccineBrandKnowledge {
  name: string;
  manufacturer: string;
  country: string;
  dosage: string;
  regimenSummary: string;
  standardDoses: string[];
}

export const POPULAR_VACCINE_BRANDS: Record<string, VaccineBrandKnowledge[]> = {
  'phế cầu': [
    {
      name: 'Prevenar 13',
      manufacturer: 'Pfizer',
      country: 'Mỹ',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Ngừa 13 chủng phế cầu. Trẻ từ 6 tuần tuổi (phác đồ 3+1: 2, 4, 6 tháng và nhắc 11-15 tháng) & Người lớn tiêm 1 mũi duy nhất.',
      standardDoses: ['Mũi 1', 'Mũi 2', 'Mũi 3', 'Mũi nhắc lại (11-15 tháng)', 'Mũi tiêm người lớn (1 liều)'],
    },
    {
      name: 'Synflorix',
      manufacturer: 'GlaxoSmithKline (GSK)',
      country: 'Bỉ',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Ngừa 10 chủng phế cầu & Hib không định typ. Cho trẻ từ 6 tuần đến 5 tuổi (phác đồ 3+1 hoặc 2+1).',
      standardDoses: ['Mũi 1', 'Mũi 2', 'Mũi 3', 'Mũi nhắc lại'],
    },
    {
      name: 'Pneumovax 23',
      manufacturer: 'MSD',
      country: 'Mỹ',
      dosage: '0.5 ml (Tiêm bắp/dưới da)',
      regimenSummary: 'Ngừa 23 chủng phế cầu. Khuyến cáo cho trẻ từ 2 tuổi trở lên và người lớn, người già có bệnh nền mạn tính.',
      standardDoses: ['Mũi củng cố bổ sung', 'Mũi nhắc lại'],
    },
  ],
  'rota': [
    {
      name: 'Rotarix',
      manufacturer: 'GlaxoSmithKline (GSK)',
      country: 'Bỉ',
      dosage: '1.5 ml (Đường uống)',
      regimenSummary: 'Phác đồ chuẩn 2 liều uống: Liều 1 từ 6 tuần tuổi, liều 2 cách liều 1 tối thiểu 4 tuần (hoàn thành trước 24 tuần tuổi).',
      standardDoses: ['Liều 1 (Uống từ 6 tuần)', 'Liều 2 (Uống sau 4 tuần)'],
    },
    {
      name: 'Rotateq',
      manufacturer: 'MSD',
      country: 'Mỹ',
      dosage: '2.0 ml (Đường uống)',
      regimenSummary: 'Phác đồ chuẩn 3 liều uống: Liều 1 từ 7.5 - 12 tuần tuổi, liều 2 và 3 cách nhau 4-10 tuần (hoàn thành trước 32 tuần tuổi).',
      standardDoses: ['Liều 1 (Uống từ 7.5 tuần)', 'Liều 2 (Uống cách 4 tuần)', 'Liều 3 (Uống hoàn thành trước 32 tuần)'],
    },
    {
      name: 'Rotavin-M1',
      manufacturer: 'Trung tâm POLYVAC',
      country: 'Việt Nam',
      dosage: '2.0 ml (Đường uống)',
      regimenSummary: 'Phác đồ 2 liều uống: Liều 1 từ 6 tuần tuổi, liều 2 cách liều 1 từ 1-2 tháng (hoàn thành trước 6 tháng tuổi).',
      standardDoses: ['Liều 1 (Uống từ 6 tuần)', 'Liều 2 (Uống sau 1-2 tháng)'],
    },
  ],
  'viêm não nhật bản': [
    {
      name: 'Imojev',
      manufacturer: 'Sanofi Pasteur',
      country: 'Pháp / Thái Lan',
      dosage: '0.5 ml (Tiêm dưới da)',
      regimenSummary: 'Vắc-xin sống giảm độc lực thế hệ mới: Phác đồ 2 mũi (Mũi 1 từ 9 tháng tuổi, Mũi 2 tiêm nhắc sau 1 - 2 năm). Không cần nhắc lại mỗi 3 năm.',
      standardDoses: ['Mũi 1 (từ 9 tháng tuổi)', 'Mũi 2 (sau mũi 1 từ 1 - 2 năm)'],
    },
    {
      name: 'Jevax',
      manufacturer: 'Vabiotech',
      country: 'Việt Nam',
      dosage: '0.5 ml (<3 tuổi) hoặc 1.0 ml (≥3 tuổi) (Tiêm dưới da)',
      regimenSummary: 'Vắc-xin bất hoạt truyền thống: Phác đồ 3 mũi cơ bản (Mũi 1 từ 1 tuổi, Mũi 2 sau 1-2 tuần, Mũi 3 sau 1 năm) + tiêm nhắc mỗi 3 năm.',
      standardDoses: ['Mũi 1 (từ 12 tháng)', 'Mũi 2 (sau mũi 1 là 1-2 tuần)', 'Mũi 3 (sau mũi 2 là 1 năm)', 'Mũi nhắc định kỳ (mỗi 3 năm)'],
    },
  ],
  'não mô cầu': [
    {
      name: 'Bexsero',
      manufacturer: 'GlaxoSmithKline (GSK)',
      country: 'Ý',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Ngừa Não mô cầu nhóm B thế hệ mới tái tổ hợp. Tiêm sớm từ 2 tháng tuổi đến người lớn 50 tuổi.',
      standardDoses: ['Mũi 1 (từ 2 tháng)', 'Mũi 2 (cách mũi 1 tối thiểu 2 tháng)', 'Mũi nhắc lại'],
    },
    {
      name: 'Menactra',
      manufacturer: 'Sanofi Pasteur',
      country: 'Mỹ',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Ngừa 4 nhóm Não mô cầu A, C, Y, W-135. Tiêm từ 9 tháng tuổi đến 55 tuổi (trẻ <2 tuổi tiêm 2 mũi, từ 2 tuổi tiêm 1 mũi).',
      standardDoses: ['Mũi 1', 'Mũi 2 (cách 3 tháng cho trẻ <2 tuổi)', 'Mũi tiêm đơn liều (từ 2 tuổi)'],
    },
    {
      name: 'Mengoc BC',
      manufacturer: 'Viện Finlay',
      country: 'Cuba',
      dosage: '0.5 ml (Tiêm bắp sâu)',
      regimenSummary: 'Ngừa Não mô cầu nhóm B và C. Tiêm từ 6 tháng tuổi. Phác đồ 2 liều cách nhau 6 - 8 tuần.',
      standardDoses: ['Mũi 1 (từ 6 tháng)', 'Mũi 2 (cách mũi 1 từ 6-8 tuần)'],
    },
  ],
  'bạch hầu': [
    {
      name: 'Hexaxim 6 trong 1',
      manufacturer: 'Sanofi Pasteur',
      country: 'Pháp',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Ngừa 6 bệnh: Bạch hầu, ho gà, uốn ván, bại liệt, Hib, viêm gan B. Dạng hỗn dịch pha sẵn tiện lợi. Phác đồ 3 mũi (2, 3, 4 tháng) + nhắc lúc 16-18 tháng.',
      standardDoses: ['Mũi 1 (2 tháng)', 'Mũi 2 (3 tháng)', 'Mũi 3 (4 tháng)', 'Mũi 4 nhắc lại (16-18 tháng)'],
    },
    {
      name: 'Infanrix Hexa 6 trong 1',
      manufacturer: 'GlaxoSmithKline (GSK)',
      country: 'Bỉ',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Ngừa 6 bệnh dạng đông khô + hỗn dịch. Phác đồ 3 mũi lúc 2, 3, 4 tháng + nhắc lúc 16-18 tháng.',
      standardDoses: ['Mũi 1 (2 tháng)', 'Mũi 2 (3 tháng)', 'Mũi 3 (4 tháng)', 'Mũi 4 nhắc lại (16-18 tháng)'],
    },
    {
      name: 'Pentaxim 5 trong 1',
      manufacturer: 'Sanofi Pasteur',
      country: 'Pháp',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Ngừa 5 bệnh: Bạch hầu, ho gà, uốn ván, bại liệt, Hib. Cần tiêm bổ sung vắc xin Viêm gan B.',
      standardDoses: ['Mũi 1', 'Mũi 2', 'Mũi 3', 'Mũi 4 nhắc lại'],
    },
    {
      name: 'Tetraxim 4 trong 1',
      manufacturer: 'Sanofi Pasteur',
      country: 'Pháp',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Ngừa 4 bệnh: Bạch hầu, uốn ván, ho gà, bại liệt. Thường dùng tiêm nhắc lúc 4 - 6 tuổi.',
      standardDoses: ['Mũi nhắc lúc 4 - 6 tuổi', 'Mũi nhắc bổ sung'],
    },
    {
      name: 'Adacel (Tdap)',
      manufacturer: 'Sanofi Pasteur',
      country: 'Canada',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Vắc xin nhắc Bạch hầu - Ho gà - Uốn ván hàm lượng giảm cho người từ 4 tuổi đến 64 tuổi và phụ nữ mang thai.',
      standardDoses: ['Mũi tiêm nhắc Tdap (1 liều mỗi 10 năm)'],
    },
    {
      name: 'Boostrix (Tdap)',
      manufacturer: 'GlaxoSmithKline (GSK)',
      country: 'Bỉ',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Vắc xin nhắc Bạch hầu - Ho gà - Uốn ván cho người từ 4 tuổi đến người già trên 65 tuổi. Nhắc lại mỗi 10 năm.',
      standardDoses: ['Mũi tiêm nhắc Boostrix (mỗi 10 năm)'],
    },
  ],
  'hpv': [
    {
      name: 'Gardasil 9',
      manufacturer: 'MSD',
      country: 'Mỹ',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Ngừa 9 chủng HPV (6, 11, 16, 18, 31, 33, 45, 52, 58). Dành cho cả nam & nữ từ 9 - 45 tuổi. Người 9-14 tuổi: 2 mũi (0-6 tháng). Từ 15 tuổi: 3 mũi (0-2-6 tháng).',
      standardDoses: ['Mũi 1', 'Mũi 2 (cách mũi 1 từ 2-6 tháng)', 'Mũi 3 (cách mũi 1 là 6 tháng)'],
    },
    {
      name: 'Gardasil 4',
      manufacturer: 'MSD',
      country: 'Mỹ',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Ngừa 4 chủng HPV (6, 11, 16, 18). Dành cho nữ từ 9 - 26 tuổi. Phác đồ 3 mũi (0-2-6 tháng).',
      standardDoses: ['Mũi 1', 'Mũi 2 (sau 2 tháng)', 'Mũi 3 (sau 6 tháng)'],
    },
  ],
  'cúm': [
    {
      name: 'Vaxigrip Tetra',
      manufacturer: 'Sanofi Pasteur',
      country: 'Pháp',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Vắc xin Cúm tứ giá 4 chủng mới nhất hàng năm. Trẻ <9 tuổi chưa tiêm cúm cần 2 mũi cách 1 tháng. Sau đó tiêm nhắc 1 mũi mỗi năm.',
      standardDoses: ['Mũi cúm mùa năm nay', 'Mũi 1 (khởi đầu cho trẻ <9 tuổi)', 'Mũi 2 (nhắc sau 1 tháng)'],
    },
    {
      name: 'Influvac Tetra',
      manufacturer: 'Abbott',
      country: 'Hà Lan',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Vắc xin Cúm tứ giá 4 chủng công nghệ kháng nguyên tinh chế. Tiêm nhắc định kỳ 1 mũi mỗi năm.',
      standardDoses: ['Mũi cúm mùa năm nay', 'Mũi nhắc định kỳ hàng năm'],
    },
    {
      name: 'GC Flu Quadrivalent',
      manufacturer: 'Green Cross',
      country: 'Hàn Quốc',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Vắc xin Cúm tứ giá 4 chủng. Nhắc 1 mũi mỗi năm trước mùa dịch hô hấp.',
      standardDoses: ['Mũi cúm mùa năm nay'],
    },
  ],
  'thủy đậu': [
    {
      name: 'Varivax',
      manufacturer: 'MSD',
      country: 'Mỹ',
      dosage: '0.5 ml (Tiêm dưới da)',
      regimenSummary: 'Vắc-xin sống giảm độc lực. Phác đồ 2 liều: Trẻ 12 tháng - 12 tuổi: Mũi 2 cách mũi 1 tối thiểu 3 tháng. Từ 13 tuổi: Mũi 2 cách mũi 1 ít nhất 1 tháng.',
      standardDoses: ['Mũi 1', 'Mũi 2'],
    },
    {
      name: 'Varicella',
      manufacturer: 'Green Cross',
      country: 'Hàn Quốc',
      dosage: '0.5 ml (Tiêm dưới da)',
      regimenSummary: 'Phòng thủy đậu cho trẻ từ 12 tháng tuổi và người lớn. Phác đồ 2 liều.',
      standardDoses: ['Mũi 1', 'Mũi 2'],
    },
    {
      name: 'Varilrix',
      manufacturer: 'GlaxoSmithKline (GSK)',
      country: 'Bỉ',
      dosage: '0.5 ml (Tiêm dưới da)',
      regimenSummary: 'Phòng ngừa bệnh thủy đậu cho trẻ từ 9 tháng tuổi trở lên. Phác đồ 2 liều.',
      standardDoses: ['Mũi 1', 'Mũi 2'],
    },
  ],
  'sởi': [
    {
      name: 'MMR II (Sởi - Quai bị - Rubella)',
      manufacturer: 'MSD',
      country: 'Mỹ',
      dosage: '0.5 ml (Tiêm dưới da)',
      regimenSummary: 'Phòng 3 bệnh Sởi, Quai bị, Rubella. Phác đồ 2 mũi: Mũi 1 từ 12 tháng, Mũi 2 lúc 4-6 tuổi (hoặc cách mũi 1 tối thiểu 1 tháng).',
      standardDoses: ['Mũi 1 (12 tháng)', 'Mũi 2 (4-6 tuổi)', 'Mũi tiêm củng cố người lớn'],
    },
    {
      name: 'Priorix (Sởi - Quai bị - Rubella)',
      manufacturer: 'GlaxoSmithKline (GSK)',
      country: 'Bỉ',
      dosage: '0.5 ml (Tiêm dưới da/bắp)',
      regimenSummary: 'Phòng 3 bệnh Sởi - Quai bị - Rubella cho trẻ từ 9 tháng tuổi trở lên và người lớn. Phác đồ 2 mũi.',
      standardDoses: ['Mũi 1 (từ 9 tháng)', 'Mũi 2 (sau 3 tháng)'],
    },
    {
      name: 'Vắc-xin Sởi đơn MVVAC',
      manufacturer: 'POLYVAC',
      country: 'Việt Nam',
      dosage: '0.5 ml (Tiêm dưới da)',
      regimenSummary: 'Vắc xin Sởi trong chương trình Tiêm chủng mở rộng lúc 9 tháng tuổi.',
      standardDoses: ['Mũi sởi 9 tháng tuổi'],
    },
  ],
  'viêm gan a': [
    {
      name: 'Avaxim 80U / 160U',
      manufacturer: 'Sanofi Pasteur',
      country: 'Pháp',
      dosage: '0.5 ml (80U trẻ em, 160U người lớn) (Tiêm bắp)',
      regimenSummary: 'Phòng Viêm gan A. Phác đồ 2 mũi: Mũi 1 từ 12 tháng tuổi, Mũi 2 tiêm nhắc sau mũi 1 từ 6 - 12 tháng.',
      standardDoses: ['Mũi 1 (từ 12 tháng)', 'Mũi 2 nhắc lại (sau 6-12 tháng)'],
    },
    {
      name: 'Twinrix (Viêm gan A + B)',
      manufacturer: 'GlaxoSmithKline (GSK)',
      country: 'Bỉ',
      dosage: '1.0 ml (Tiêm bắp)',
      regimenSummary: 'Kết hợp phòng cả Viêm gan A và Viêm gan B. Phác đồ 3 liều theo lịch 0, 1 và 6 tháng.',
      standardDoses: ['Mũi 1 (tháng 0)', 'Mũi 2 (tháng 1)', 'Mũi 3 (tháng 6)'],
    },
  ],
  'viêm gan b': [
    {
      name: 'Engerix B',
      manufacturer: 'GlaxoSmithKline (GSK)',
      country: 'Bỉ',
      dosage: '0.5 ml (trẻ <20 tuổi, 10mcg) hoặc 1.0 ml (người lớn, 20mcg) (Tiêm bắp)',
      regimenSummary: 'Phòng Viêm gan B tái tổ hợp. Phác đồ 3 mũi cơ bản (0-1-6 tháng) và tiêm nhắc khi kháng thể giảm dưới 10 mIU/ml.',
      standardDoses: ['Mũi 1 (tháng 0)', 'Mũi 2 (sau 1 tháng)', 'Mũi 3 (sau 6 tháng)', 'Mũi tiêm nhắc kháng thể'],
    },
    {
      name: 'Euvax B',
      manufacturer: 'Sanofi Pasteur',
      country: 'Hàn Quốc',
      dosage: '0.5 ml hoặc 1.0 ml (Tiêm bắp)',
      regimenSummary: 'Vắc xin Viêm gan B bất hoạt tái tổ hợp. Phác đồ 3 liều 0-1-6 tháng.',
      standardDoses: ['Mũi 1', 'Mũi 2', 'Mũi 3', 'Mũi nhắc lại'],
    },
    {
      name: 'Heberbiovac HB',
      manufacturer: 'CIGB',
      country: 'Cuba',
      dosage: '0.5 ml hoặc 1.0 ml (Tiêm bắp)',
      regimenSummary: 'Phòng viêm gan B cho mọi lứa tuổi. Phác đồ 0-1-6 tháng.',
      standardDoses: ['Mũi 1', 'Mũi 2', 'Mũi 3'],
    },
  ],
  'zona': [
    {
      name: 'Shingrix',
      manufacturer: 'GlaxoSmithKline (GSK)',
      country: 'Bỉ',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Phòng Zona thần kinh & đau thần kinh sau zona. Hiệu quả >90%. Phác đồ 2 liều: Mũi 2 cách mũi 1 từ 2 đến 6 tháng. Cho người từ 50 tuổi hoặc nguy cơ cao.',
      standardDoses: ['Mũi 1 (từ 50 tuổi)', 'Mũi 2 (cách mũi 1 từ 2-6 tháng)'],
    },
  ],
  'dại': [
    {
      name: 'Verorab',
      manufacturer: 'Sanofi Pasteur',
      country: 'Pháp',
      dosage: '0.5 ml (Tiêm bắp) hoặc 0.1 ml (Tiêm trong da)',
      regimenSummary: 'Vắc xin phòng Dại tế bào Vero tinh chế an toàn. Dùng dự phòng trước phơi nhiễm (3 mũi: N0-N7-N21/28) hoặc sau khi bị súc vật cắn (5 mũi: N0-N3-N7-N14-N28).',
      standardDoses: ['Mũi 1 (Ngày 0)', 'Mũi 2 (Ngày 3/7)', 'Mũi 3 (Ngày 7/21)', 'Mũi 4 (Ngày 14)', 'Mũi 5 (Ngày 28)'],
    },
    {
      name: 'Abhayrab',
      manufacturer: 'Human Biologicals',
      country: 'Ấn Độ',
      dosage: '0.5 ml (Tiêm bắp)',
      regimenSummary: 'Vắc xin phòng dại tinh chế dùng trước hoặc sau phơi nhiễm.',
      standardDoses: ['Mũi 1 (Ngày 0)', 'Mũi 2 (Ngày 3)', 'Mũi 3 (Ngày 7)', 'Mũi 4 (Ngày 14)', 'Mũi 5 (Ngày 28)'],
    },
  ],
};

const COMMON_FACILITIES = [
  'Trung tâm Tiêm chủng VNVC',
  'Viện Pasteur TP.HCM / Hà Nội',
  'Trạm Y tế Phường / Xã',
  'Bệnh viện Nhi Đồng / Nhi TW',
  'Bệnh viện Đa khoa / Tư nhân',
  'Trung tâm Kiểm soát Bệnh tật (CDC)',
];

export interface AddDoseForDiseaseModalProps {
  visible: boolean;
  diseaseName: string;
  memberId: string;
  memberName: string;
  onClose: () => void;
  onSuccess: () => Promise<void> | void;
}

export const AddDoseForDiseaseModal: React.FC<AddDoseForDiseaseModalProps> = ({
  visible,
  diseaseName,
  memberId,
  memberName,
  onClose,
  onSuccess,
}) => {
  // Lọc tìm hãng vắc-xin phù hợp với tên bệnh
  const matchedBrands = useMemo(() => {
    if (!diseaseName) return [];
    const norm = diseaseName.toLowerCase();
    for (const [key, brands] of Object.entries(POPULAR_VACCINE_BRANDS)) {
      if (norm.includes(key) || key.includes(norm)) {
        return brands;
      }
    }
    // Gợi ý mặc định nếu không khớp từ khóa
    return [];
  }, [diseaseName]);

  const [selectedBrandIndex, setSelectedBrandIndex] = useState<number | null>(null);
  const [vaccineName, setVaccineName] = useState<string>('');
  const [dosage, setDosage] = useState<string>('0.5 ml (Tiêm bắp)');
  const [doseName, setDoseName] = useState<string>('Mũi 1');
  const [doseOrder, setDoseOrder] = useState<number>(1);

  // Status: 'completed' (đã tiêm) hay 'scheduled' (hẹn tiêm)
  const [isCompleted, setIsCompleted] = useState<boolean>(true);
  const [targetDate, setTargetDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [showCalendar, setShowCalendar] = useState<boolean>(false);

  const [location, setLocation] = useState<string>('Trung tâm Tiêm chủng VNVC');
  const [batchNumber, setBatchNumber] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [applyToAll, setApplyToAll] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [existingDoses, setExistingDoses] = useState<ExistingDoseInfo[]>([]);
  const [autoScheduleNext, setAutoScheduleNext] = useState<boolean>(true);
  const [allDoseOrders, setAllDoseOrders] = useState<number[]>([]);

  // Quy tắc giãn cách & thời gian bảo vệ theo bệnh / vắc-xin đang chọn
  const intervalRule = useMemo(() => findVaccineIntervalRule(diseaseName, vaccineName), [diseaseName, vaccineName]);

  // Khi mở modal hoặc đổi bệnh, reset và điền mặc định
  useEffect(() => {
    if (visible) {
      const today = new Date().toISOString().slice(0, 10);
      setTargetDate(today);
      setIsCompleted(true);
      setBatchNumber('');
      setNotes('');
      setApplyToAll(false);
      setAutoScheduleNext(true);
      setExistingDoses([]);
      setAllDoseOrders([]);

      if (matchedBrands.length > 0) {
        setSelectedBrandIndex(0);
        const first = matchedBrands[0];
        setVaccineName(`${first.name} (${first.manufacturer} - ${first.country})`);
        setDosage(first.dosage);
        setDoseName(first.standardDoses[0] || 'Mũi 1');
        setDoseOrder(1);
      } else {
        setSelectedBrandIndex(null);
        setVaccineName(diseaseName);
        setDosage('0.5 ml (Tiêm bắp)');
        setDoseName('Mũi 1');
        setDoseOrder(1);
      }
    }
  }, [visible, diseaseName, matchedBrands]);

  // Tải các mũi đã tiêm / đã hẹn của bệnh này để tính giãn cách và gợi ý mũi kế tiếp
  useEffect(() => {
    if (!visible || !memberId || !diseaseName) return;
    let cancelled = false;
    const diseaseKey = normalizeVaccineText(diseaseName);
    vaccineService
      .getMemberSchedule(memberId, true)
      .then((res) => {
        if (cancelled) return;
        const sameDisease = (res?.vaccines || []).filter((v) =>
          normalizeVaccineText(`${v.disease_prevented || ''} ${v.vaccine_name || ''}`).includes(diseaseKey)
        );
        setAllDoseOrders(sameDisease.map((v) => Number(v.dose_order) || 1));
        const doses: ExistingDoseInfo[] = sameDisease
          .filter(
            (v) =>
              v.status === 'completed' ||
              Boolean(v.administered_date) ||
              ['Theo chỉ định', 'Cả gia đình'].includes(v.target_age_group || '')
          )
          .filter((v) => v.status !== 'skipped')
          .map((v) => ({
            id: v.id,
            doseOrder: Number(v.dose_order) || 1,
            doseName: v.dose_name,
            date: String(v.administered_date || v.scheduled_date || '').slice(0, 10),
            status: v.status,
          }))
          .filter((d) => d.date)
          .sort((a, b) => a.date.localeCompare(b.date));
        setExistingDoses(doses);

        if (doses.length > 0) {
          const last = doses[doses.length - 1];
          const nextOrder = Math.max(...doses.map((d) => d.doseOrder)) + 1;
          setDoseOrder(nextOrder);
          setDoseName(`Mũi ${nextOrder}`);
          const rule = findVaccineIntervalRule(diseaseName);
          const suggested = addDaysIso(last.date, getRecommendedIntervalDays(rule, last.doseOrder));
          const today = new Date().toISOString().slice(0, 10);
          if (suggested > today) {
            setIsCompleted(false);
            setTargetDate(suggested);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setExistingDoses([]);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, memberId, diseaseName]);

  const intervalCheck = useMemo(
    () => checkDoseInterval(intervalRule, existingDoses, targetDate, doseOrder || 1),
    [intervalRule, existingDoses, targetDate, doseOrder]
  );

  const lastDose = existingDoses.length > 0 ? existingDoses[existingDoses.length - 1] : null;
  const earliestNextDate = lastDose ? addDaysIso(lastDose.date, getMinIntervalDays(intervalRule, lastDose.doseOrder)) : null;

  // Mũi kế tiếp sau mũi đang thêm (để tự động hẹn lịch)
  const nextDoseAfterThis = useMemo(() => {
    if (!intervalRule || !targetDate) return null;
    const order = doseOrder || 1;
    // Đã có sẵn mũi kế tiếp trong sổ (theo phác đồ chuẩn) thì không tạo trùng
    if (allDoseOrders.includes(order + 1)) return null;
    if (order < intervalRule.totalDoses) {
      return { order: order + 1, date: addDaysIso(targetDate, getRecommendedIntervalDays(intervalRule, order)), isBooster: false };
    }
    if (intervalRule.boosterDays) {
      return { order: order + 1, date: addDaysIso(targetDate, intervalRule.boosterDays), isBooster: true };
    }
    return null;
  }, [intervalRule, targetDate, doseOrder, allDoseOrders]);

  const handleSelectBrand = (index: number) => {
    setSelectedBrandIndex(index);
    const b = matchedBrands[index];
    if (b) {
      setVaccineName(`${b.name} (${b.manufacturer} - ${b.country})`);
      setDosage(b.dosage);
      setDoseName(b.standardDoses[0] || 'Mũi 1');
      setDoseOrder(1);
    }
  };

  const handleSelectDose = (d: string, index: number) => {
    setDoseName(d);
    // Cố gắng tách số từ tên mũi, ví dụ 'Mũi 2' -> 2
    const match = d.match(/\d+/);
    if (match) {
      setDoseOrder(Number(match[0]));
    } else {
      setDoseOrder(index + 1);
    }
  };

  const submitDose = async (dateToSave: string) => {
    const trimmedName = vaccineName.trim();
    setLoading(true);
    try {
      const notesParts: string[] = [];
      if (dosage.trim()) {
        notesParts.push(`Liều lượng: ${dosage.trim()}`);
      }
      if (notes.trim()) {
        notesParts.push(notes.trim());
      }
      const fullNotes = notesParts.join(' | ');

      await vaccineService.addCustomVaccine({
        familyMemberId: memberId,
        vaccineName: trimmedName,
        diseasePrevented: diseaseName || trimmedName,
        doseName: doseName.trim() || 'Mũi tiêm bổ sung',
        doseOrder: doseOrder || 1,
        scheduledDate: dateToSave,
        administeredDate: isCompleted ? dateToSave : undefined,
        administeredLocation: location.trim() || undefined,
        batchNumber: batchNumber.trim() || undefined,
        notes: fullNotes || undefined,
        status: isCompleted ? 'completed' : 'scheduled',
        applyToAll: applyToAll,
        checkInterval: true,
      });

      // Tự động hẹn lịch mũi kế tiếp theo đúng khoảng cách khuyến nghị
      let nextMsg = '';
      if (isCompleted && autoScheduleNext && nextDoseAfterThis) {
        const order = doseOrder || 1;
        try {
          await vaccineService.addCustomVaccine({
            familyMemberId: memberId,
            vaccineName: trimmedName,
            diseasePrevented: diseaseName || trimmedName,
            doseName: nextDoseAfterThis.isBooster ? 'Mũi nhắc lại' : `Mũi ${nextDoseAfterThis.order}`,
            doseOrder: nextDoseAfterThis.order,
            scheduledDate: nextDoseAfterThis.date,
            notes: `Tự động hẹn theo khoảng cách khuyến nghị sau ${doseName.trim() || `mũi ${order}`}`,
            status: 'scheduled',
          });
          nextMsg = `\n📅 Đã tự hẹn ${nextDoseAfterThis.isBooster ? 'mũi nhắc lại' : `mũi ${nextDoseAfterThis.order}`} vào ${formatVNDate(nextDoseAfterThis.date)}.`;
        } catch {
          // Không chặn luồng chính nếu tạo lịch hẹn thất bại
        }
      }

      const protectionMsg = intervalRule ? `\n🛡️ Thời gian bảo vệ: ${intervalRule.protection}` : '';
      showAppAlert('Thành công', `Đã thêm ${doseName} (${trimmedName}) cho ${memberName} thành công!${nextMsg}${protectionMsg}`);
      await onSuccess();
      onClose();
    } catch (e: any) {
      const data = e?.response?.data;
      if (data?.code === 'DOSE_INTERVAL_TOO_SHORT' && data?.earliestValidDate) {
        const earliest: string = data.earliestValidDate;
        confirmDialog(
          '⏱️ Chưa đủ thời gian giãn cách',
          `${data.message}\n\nDời mũi này sang ngày ${formatVNDate(earliest)}?`,
          () => {
            setTargetDate(earliest);
            if (earliest > new Date().toISOString().slice(0, 10)) setIsCompleted(false);
          },
          'Dời ngày'
        );
      } else {
        showAppAlert(
          data?.code === 'DOSE_INTERVAL_TOO_SHORT' ? '⏱️ Chưa đủ thời gian giãn cách' : 'Lỗi',
          data?.message || 'Không thể thêm mũi tiêm. Vui lòng thử lại.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    const trimmedName = vaccineName.trim();
    if (!trimmedName) {
      showAppAlert('Thiếu thông tin', 'Vui lòng nhập tên vắc xin hoặc chọn hãng sản xuất.');
      return;
    }
    if (!targetDate) {
      showAppAlert('Thiếu ngày', 'Vui lòng chọn ngày đã tiêm hoặc ngày khuyến nghị tiêm.');
      return;
    }

    // Bắt buộc đảm bảo thời gian giãn cách tối thiểu giữa các mũi
    if (!intervalCheck.ok) {
      const earliest = intervalCheck.earliestValidDate;
      if (earliest) {
        confirmDialog(
          '⏱️ Chưa đủ thời gian giãn cách',
          `${intervalCheck.message}\n\nNgày sớm nhất hợp lệ: ${formatVNDate(earliest)}. Dời mũi này sang ngày đó?`,
          () => {
            setTargetDate(earliest);
            if (earliest > new Date().toISOString().slice(0, 10)) setIsCompleted(false);
          },
          'Dời ngày'
        );
      } else {
        showAppAlert('⏱️ Chưa đủ thời gian giãn cách', intervalCheck.message || 'Vui lòng chọn ngày khác.');
      }
      return;
    }

    await submitDose(targetDate);
  };

  const selectedBrand = selectedBrandIndex !== null ? matchedBrands[selectedBrandIndex] : null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={onClose}>
        <TouchableWithoutFeedback>
          <View style={styles.modalContainer}>
            {/* Header Modal */}
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalBadge}>THÊM MŨI THEO HÃNG & LIỀU LƯỢNG</Text>
                <Text style={styles.modalTitle} numberOfLines={1}>
                  <AppIcon name="plus" /> {diseaseName}
                </Text>
                <Text style={styles.modalSub}>
                  Áp dụng cho: <Text style={{ fontWeight: '700', color: '#0D9488' }}>{memberName}</Text>
                </Text>
              </View>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <AppIcon name="close" style={styles.closeText} standalone />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.scrollBody} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {/* PHẦN 1: CHỌN HÃNG VẮC-XIN PHỔ BIẾN CỦA BỆNH NÀY */}
              {matchedBrands.length > 0 && (
                <View style={styles.sectionWrap}>
                  <View style={styles.sectionTitleRow}>
                    <Text style={styles.sectionTitle}><AppIcon name="factory" /> Chọn hãng vắc-xin phổ biến:</Text>
                    <Text style={styles.sectionTip}>1 chạm để tự điền liều lượng & phác đồ</Text>
                  </View>

                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.brandCardsScroll}>
                    {matchedBrands.map((brand, idx) => {
                      const isSelected = selectedBrandIndex === idx;
                      return (
                        <TouchableOpacity
                          key={brand.name}
                          style={[styles.brandCard, isSelected && styles.brandCardActive]}
                          onPress={() => handleSelectBrand(idx)}
                          activeOpacity={0.8}
                        >
                          <View style={styles.brandCardTop}>
                            <Text style={[styles.brandName, isSelected && styles.brandNameActive]}>
                              {withIcons(brand.name)}
                            </Text>
                            <View style={[styles.countryBadge, isSelected && styles.countryBadgeActive]}>
                              <Text style={[styles.countryText, isSelected && styles.countryTextActive]}>
                                {brand.country}
                              </Text>
                            </View>
                          </View>
                          <Text style={styles.brandManufacturer}>{brand.manufacturer}</Text>
                          <View style={styles.brandDoseInfo}>
                            <Text style={styles.brandDoseText}><AppIcon name="water-outline" /> {brand.dosage}</Text>
                          </View>
                          {isSelected && (
                            <View style={styles.brandSelectedCheck}>
                              <Text style={styles.brandSelectedCheckText}><AppIcon name="check" /> Đang chọn</Text>
                            </View>
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  {/* THÔNG TIN PHÁC ĐỒ CỦA HÃNG ĐANG CHỌN */}
                  {selectedBrand && (
                    <View style={styles.brandDetailBox}>
                      <Text style={styles.brandDetailTitle}><AppIcon name="lightbulb-on-outline" /> Phác đồ khuyến cáo của {withIcons(selectedBrand.name)}:</Text>
                      <Text style={styles.brandDetailBody}>{selectedBrand.regimenSummary}</Text>
                    </View>
                  )}
                </View>
              )}

              {/* THỜI GIAN BẢO VỆ & GIÃN CÁCH GIỮA CÁC MŨI */}
              <View style={styles.intervalInfoBox}>
                <Text style={styles.intervalInfoTitle}>
                  <AppIcon name="shield-check-outline" /> Thời gian bảo vệ & giãn cách {intervalRule ? `— ${intervalRule.label}` : ''}
                </Text>
                {intervalRule ? (
                  <>
                    <Text style={styles.intervalInfoLine}>• Hiệu lực: {intervalRule.protection}</Text>
                    <Text style={styles.intervalInfoLine}>• Phác đồ: {intervalRule.scheduleText}</Text>
                    {intervalRule.boosterText ? (
                      <Text style={styles.intervalInfoLine}>• Nhắc lại: {intervalRule.boosterText}</Text>
                    ) : null}
                  </>
                ) : (
                  <Text style={styles.intervalInfoLine}>
                    • Chưa có dữ liệu riêng cho vắc-xin này. Mặc định các mũi cùng loại cách nhau tối thiểu 4 tuần — hãy làm theo chỉ định của bác sĩ.
                  </Text>
                )}
                {existingDoses.length > 0 && (
                  <View style={styles.existingDosesWrap}>
                    <Text style={styles.intervalInfoSub}>Các mũi đã có:</Text>
                    {existingDoses.map((d) => (
                      <Text key={`${d.id}-${d.date}`} style={styles.intervalInfoLine}>
                        {d.status === 'completed' ? <AppIcon name="check-circle-outline" color="#16A34A" /> : <AppIcon name="calendar-month-outline" />} {d.doseName || `Mũi ${d.doseOrder}`} — {formatVNDate(d.date)}
                      </Text>
                    ))}
                    {lastDose && earliestNextDate && (
                      <Text style={styles.intervalInfoHighlight}>
                        <AppIcon name="timer-outline" /> Mũi tiếp theo sớm nhất: {formatVNDate(earliestNextDate)} (cách{' '}
                        {formatIntervalDays(getMinIntervalDays(intervalRule, lastDose.doseOrder))})
                      </Text>
                    )}
                  </View>
                )}
              </View>

              {/* TÊN VẮC XIN HOẶC HÃNG KHÁC */}
              <View style={styles.fieldWrap}>
                <Text style={styles.label}>
                  <AppIcon name="needle" /> Tên vắc-xin / Hãng sản xuất <Text style={styles.required}>*</Text>
                </Text>
                <TextInput
                  style={styles.textInput}
                  value={vaccineName}
                  onChangeText={(val) => {
                    setVaccineName(val);
                    setSelectedBrandIndex(null);
                  }}
                  placeholder="Nhập tên vắc xin hoặc hãng sản xuất..."
                  placeholderTextColor="#94A3B8"
                />
              </View>

              {/* LIỀU LƯỢNG & ĐƯỜNG TIÊM */}
              <View style={styles.fieldWrap}>
                <Text style={styles.label}>
                  <AppIcon name="water-outline" /> Liều lượng & Đường dùng (Mỗi hãng có thể khác nhau)
                </Text>
                <TextInput
                  style={styles.textInput}
                  value={dosage}
                  onChangeText={setDosage}
                  placeholder="Ví dụ: 0.5 ml (Tiêm bắp), 1.5 ml (Đường uống)..."
                  placeholderTextColor="#94A3B8"
                />
                <View style={styles.quickChipsWrap}>
                  {['0.5 ml (Tiêm bắp)', '0.5 ml (Dưới da)', '0.1 ml (Trong da)', '1.5 ml (Đường uống)', '2.0 ml (Đường uống)'].map((opt) => (
                    <TouchableOpacity
                      key={opt}
                      style={[styles.quickChip, dosage === opt && styles.quickChipActive]}
                      onPress={() => setDosage(opt)}
                    >
                      <Text style={[styles.quickChipText, dosage === opt && styles.quickChipTextActive]}>{opt}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* CHỌN MŨI TIÊM / THỨ TỰ */}
              <View style={styles.fieldWrap}>
                <Text style={styles.label}>
                  <AppIcon name="numeric" /> Tên mũi / Thứ tự liều <Text style={styles.required}>*</Text>
                </Text>
                <TextInput
                  style={styles.textInput}
                  value={doseName}
                  onChangeText={setDoseName}
                  placeholder="Ví dụ: Mũi 1, Mũi 2, Mũi nhắc lại..."
                  placeholderTextColor="#94A3B8"
                />
                {/* Gợi ý mũi tiêm chuẩn của hãng */}
                <View style={styles.quickChipsWrap}>
                  {(selectedBrand?.standardDoses || ['Mũi 1', 'Mũi 2', 'Mũi 3', 'Mũi nhắc lại', 'Liều bổ sung']).map((d, i) => (
                    <TouchableOpacity
                      key={d}
                      style={[styles.quickChip, doseName === d && styles.quickChipActive]}
                      onPress={() => handleSelectDose(d, i)}
                    >
                      <Text style={[styles.quickChipText, doseName === d && styles.quickChipTextActive]}>{d}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* TRẠNG THÁI: ĐÃ TIÊM XONG vs LÊN LỊCH HẸN */}
              <View style={styles.fieldWrap}>
                <Text style={styles.label}><AppIcon name="clipboard-text-outline" /> Trạng thái mũi tiêm</Text>
                <View style={styles.statusToggleRow}>
                  <TouchableOpacity
                    style={[styles.statusToggleBtn, isCompleted && styles.statusToggleBtnDone]}
                    onPress={() => setIsCompleted(true)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.statusToggleText, isCompleted && styles.statusToggleTextDone]}>
                      <AppIcon name="check" /> Đã tiêm xong
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.statusToggleBtn, !isCompleted && styles.statusToggleBtnUpcoming]}
                    onPress={() => setIsCompleted(false)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.statusToggleText, !isCompleted && styles.statusToggleTextUpcoming]}>
                      <AppIcon name="calendar-month-outline" /> Ngày khuyến nghị
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* CHỌN NGÀY (TÁI SỬ DỤNG CALENDAR PICKER) */}
              <View style={styles.fieldWrap}>
                <Text style={styles.label}>
                  {isCompleted ? <><AppIcon name="calendar-month-outline" />{" Ngày đã tiêm"}</> : <><AppIcon name="calendar-month-outline" />{" Ngày khuyến nghị tiêm"}</>} <Text style={styles.required}>*</Text>
                </Text>
                <TouchableOpacity
                  style={styles.dateSelectorBox}
                  onPress={() => setShowCalendar(!showCalendar)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.dateSelectorValue}>
                    {formatVNDate(targetDate)}
                  </Text>
                  <Text style={styles.dateSelectorIcon}><AppIcon name="calendar-month-outline" /> {showCalendar ? 'Thu gọn' : 'Đổi ngày'}</Text>
                </TouchableOpacity>

                {!intervalCheck.ok && (
                  <View style={styles.intervalWarnBox}>
                    <Text style={styles.intervalWarnText}><AppIcon name="alert-outline" color="#D97706" /> {intervalCheck.message}</Text>
                    {intervalCheck.earliestValidDate && (
                      <TouchableOpacity
                        style={styles.intervalFixBtn}
                        onPress={() => {
                          const d = intervalCheck.earliestValidDate as string;
                          setTargetDate(d);
                          if (d > new Date().toISOString().slice(0, 10)) setIsCompleted(false);
                        }}
                      >
                        <Text style={styles.intervalFixBtnText}>Dời sang {formatVNDate(intervalCheck.earliestValidDate)}</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}

                {showCalendar && (
                  <View style={styles.calendarWrapper}>
                    <CalendarPicker
                      value={targetDate}
                      onDateChange={(date: string) => {
                        setTargetDate(date);
                        setShowCalendar(false);
                      }}
                      maxDate={isCompleted ? new Date().toISOString().slice(0, 10) : undefined}
                      locale="vi"
                    />
                  </View>
                )}
              </View>

              {/* CƠ SỞ TIÊM CHỦNG */}
              <View style={styles.fieldWrap}>
                <Text style={styles.label}><AppIcon name="hospital-building" /> Cơ sở tiêm chủng</Text>
                <TextInput
                  style={styles.textInput}
                  value={location}
                  onChangeText={setLocation}
                  placeholder="Ví dụ: Trung tâm Tiêm chủng VNVC..."
                  placeholderTextColor="#94A3B8"
                />
                <View style={styles.quickChipsWrap}>
                  {COMMON_FACILITIES.map((fac) => (
                    <TouchableOpacity
                      key={fac}
                      style={[styles.quickChip, location === fac && styles.quickChipActive]}
                      onPress={() => setLocation(fac)}
                    >
                      <Text style={[styles.quickChipText, location === fac && styles.quickChipTextActive]}>{fac}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* SỐ LÔ VẮC XIN */}
              <View style={styles.fieldWrap}>
                <Text style={styles.label}><AppIcon name="tag-outline" /> Số lô vắc-xin (Lot No - Tùy chọn)</Text>
                <TextInput
                  style={styles.textInput}
                  value={batchNumber}
                  onChangeText={setBatchNumber}
                  placeholder="Xem trên nhãn hoặc hóa đơn tiêm chủng..."
                  placeholderTextColor="#94A3B8"
                />
              </View>

              {/* GHI CHÚ */}
              <View style={styles.fieldWrap}>
                <Text style={styles.label}><AppIcon name="note-edit-outline" /> Ghi chú & Theo dõi phản ứng sau tiêm</Text>
                <TextInput
                  style={[styles.textInput, { height: 60 }]}
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Ví dụ: Bé ngoan, không sốt, tiêm tay trái..."
                  placeholderTextColor="#94A3B8"
                  multiline
                />
              </View>

              {/* TỰ ĐỘNG HẸN MŨI KẾ TIẾP */}
              {isCompleted && nextDoseAfterThis && (
                <View style={styles.syncRow}>
                  <View style={{ flex: 1, paddingRight: 12 }}>
                    <Text style={styles.syncTitle}>
                      Tự động hẹn {nextDoseAfterThis.isBooster ? 'mũi nhắc lại' : `mũi ${nextDoseAfterThis.order}`}
                    </Text>
                    <Text style={styles.syncSub}>
                      Dự kiến ngày {formatVNDate(nextDoseAfterThis.date)} theo khoảng cách khuyến nghị
                    </Text>
                  </View>
                  <Switch
                    value={autoScheduleNext}
                    onValueChange={setAutoScheduleNext}
                    trackColor={{ false: '#CBD5E1', true: '#0D9488' }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              )}

              {/* ĐỒNG BỘ CẢ NHÀ HOẶC CHỈ CHO THÀNH VIÊN HIỆN TẠI */}
              <View style={styles.syncRow}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <Text style={styles.syncTitle}>Áp dụng cho toàn bộ gia đình</Text>
                  <Text style={styles.syncSub}>
                    Bật nếu mũi này đăng ký tiêm chung cho tất cả các thành viên
                  </Text>
                </View>
                <Switch
                  value={applyToAll}
                  onValueChange={setApplyToAll}
                  trackColor={{ false: '#CBD5E1', true: '#0D9488' }}
                  thumbColor="#FFFFFF"
                />
              </View>
            </ScrollView>

            {/* Footer Buttons */}
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.btnCancel} onPress={onClose} disabled={loading}>
                <Text style={styles.btnCancelText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btnSubmit, loading && { opacity: 0.7 }]}
                onPress={handleSubmit}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.btnSubmitText}>
                    <AppIcon name="content-save-outline" /> Lưu mũi tiêm ({isCompleted ? 'Đã tiêm' : 'Khuyến nghị'})
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </TouchableWithoutFeedback>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  intervalInfoBox: {
    backgroundColor: '#F0F9FF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    padding: 12,
    marginBottom: 14,
  },
  intervalInfoTitle: { fontSize: 13, fontWeight: '800', color: '#0369A1', marginBottom: 6 },
  intervalInfoSub: { fontSize: 12, fontWeight: '700', color: '#334155', marginTop: 6, marginBottom: 2 },
  intervalInfoLine: { fontSize: 12, color: '#334155', lineHeight: 18 },
  intervalInfoHighlight: { fontSize: 12, fontWeight: '700', color: '#0D9488', marginTop: 4 },
  existingDosesWrap: { marginTop: 4, borderTopWidth: 1, borderTopColor: '#E0F2FE', paddingTop: 4 },
  intervalWarnBox: {
    marginTop: 8,
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    padding: 10,
  },
  intervalWarnText: { fontSize: 12, color: '#B91C1C', lineHeight: 18 },
  intervalFixBtn: {
    alignSelf: 'flex-start',
    marginTop: 6,
    backgroundColor: '#DC2626',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  intervalFixBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0D9488',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 16,
    color: '#64748B',
    fontWeight: '700',
  },
  scrollBody: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  sectionWrap: {
    marginBottom: 16,
  },
  sectionTitleRow: {
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  sectionTip: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  brandCardsScroll: {
    gap: 10,
    paddingVertical: 4,
  },
  brandCard: {
    width: 220,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  brandCardActive: {
    borderColor: '#0D9488',
    backgroundColor: '#F0FDFA',
  },
  brandCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  brandName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1E293B',
    flex: 1,
  },
  brandNameActive: {
    color: '#0F766E',
  },
  countryBadge: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: 6,
  },
  countryBadgeActive: {
    backgroundColor: '#CCFBF1',
  },
  countryText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
  },
  countryTextActive: {
    color: '#0D9488',
  },
  brandManufacturer: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 6,
  },
  brandDoseInfo: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignSelf: 'flex-start',
  },
  brandDoseText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#0369A1',
  },
  brandSelectedCheck: {
    marginTop: 8,
    alignSelf: 'flex-start',
    backgroundColor: '#0D9488',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  brandSelectedCheckText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  brandDetailBox: {
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#3B82F6',
  },
  brandDetailTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1E40AF',
    marginBottom: 2,
  },
  brandDetailBody: {
    fontSize: 11,
    color: '#1E3A8A',
    lineHeight: 16,
  },
  fieldWrap: {
    marginBottom: 14,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
  },
  required: {
    color: '#DC2626',
  },
  textInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
  },
  quickChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  quickChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  quickChipActive: {
    backgroundColor: '#0D9488',
    borderColor: '#0D9488',
  },
  quickChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  quickChipTextActive: {
    color: '#FFFFFF',
  },
  statusToggleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statusToggleBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  statusToggleBtnDone: {
    backgroundColor: '#DCFCE7',
    borderColor: '#16A34A',
  },
  statusToggleBtnUpcoming: {
    backgroundColor: '#E0F2FE',
    borderColor: '#0284C7',
  },
  statusToggleText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  statusToggleTextDone: {
    color: '#15803D',
  },
  statusToggleTextUpcoming: {
    color: '#0369A1',
  },
  dateSelectorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dateSelectorValue: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  dateSelectorIcon: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0D9488',
  },
  calendarWrapper: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    marginTop: 8,
    padding: 8,
  },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
  },
  syncTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  syncSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  btnCancel: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnCancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
  },
  btnSubmit: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#0D9488',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0D9488',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  btnSubmitText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
