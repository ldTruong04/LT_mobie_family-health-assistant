import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
  TouchableWithoutFeedback,
  KeyboardAvoidingView,
  Platform,
  Image,
  ActivityIndicator,
} from 'react-native';
import {
  useAudioRecorder,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  readAudioUriAsBase64,
} from '../../utils/audioRecorder';
import { useFamily } from '../../context/FamilyContext';
import { vitalsService, AddVitalSignPayload } from '../../api/vitals.service';
import {
  aiAutomationService,
  extractVitalsFromTextLocal,
  ParsedHealthLogResult,
} from '../../api/aiAutomation.service';
import { takePhotoWithCamera, pickPhotoFromGallery } from '../../utils/cameraHelper';
import { VitalSign, GlucoseState, MyFamilyItem } from '../../types';
import { CalendarPicker } from '../../components/common/CalendarPicker';
import { colors, spacing, borderRadius } from '../../theme';

import { AppIcon, withIcons } from '../../components/common/AppIcon';
export type VitalInputMode = 'manual' | 'voice' | 'camera';

interface AddVitalModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialData?: VitalSign | null;
}

export type VitalType =
  | 'blood_pressure'
  | 'heart_rate'
  | 'blood_glucose'
  | 'spo2'
  | 'temperature'
  | 'weight'
  | 'height'
  | 'other';

interface VitalTypeOption {
  key: VitalType;
  label: string;
  shortLabel: string;
  icon: string;
  unit: string;
}

const VITAL_TYPES: VitalTypeOption[] = [
  { key: 'blood_pressure', label: 'Huyết áp', shortLabel: 'Huyết áp', icon: '🩺', unit: 'mmHg' },
  { key: 'heart_rate', label: 'Nhịp tim', shortLabel: 'Nhịp tim', icon: '💓', unit: 'bpm' },
  { key: 'blood_glucose', label: 'Đường huyết', shortLabel: 'Đường huyết', icon: '🩸', unit: 'mg/dL' },
  { key: 'spo2', label: 'Oxy máu (SpO2)', shortLabel: 'SpO2', icon: '🫁', unit: '%' },
  { key: 'temperature', label: 'Nhiệt độ', shortLabel: 'Nhiệt độ', icon: '🌡️', unit: '°C' },
  { key: 'weight', label: 'Cân nặng', shortLabel: 'Cân nặng', icon: '⚖️', unit: 'kg' },
  { key: 'height', label: 'Chiều cao', shortLabel: 'Chiều cao', icon: '📏', unit: 'cm' },
  { key: 'other', label: 'Chỉ số khác', shortLabel: 'Khác', icon: '', unit: '' },
];

const GLUCOSE_OPTIONS: { key: GlucoseState; label: string; icon: string }[] = [
  { key: 'fasting', label: 'Lúc đói', icon: '' },
  { key: 'before_meal', label: 'Trước ăn', icon: '' },
  { key: 'after_meal', label: 'Sau ăn (2h)', icon: '' },
  { key: 'before_sleep', label: 'Trước khi ngủ', icon: '' },
  { key: 'other', label: 'Khác', icon: '' },
];

const normalizeDecimalInput = (value: string): string => {
  const normalized = value.replace(/,/g, '.').replace(/[^\d.]/g, '');
  const firstDotIndex = normalized.indexOf('.');
  if (firstDotIndex === -1) return normalized;
  return `${normalized.slice(0, firstDotIndex + 1)}${normalized.slice(firstDotIndex + 1).replace(/\./g, '')}`;
};

export const AddVitalModal: React.FC<AddVitalModalProps> = ({
  visible,
  onClose,
  onSuccess,
  initialData,
}) => {
  const { families, activeMember, setActiveMember, canOperateMember } = useFamily();

  // Danh sách các thành viên mà user có quyền ghi nhận sinh hiệu
  const operableFamilies = useMemo(() => {
    return families.filter((f) => canOperateMember(f));
  }, [families, canOperateMember]);

  // Selected member & type
  const [selectedMember, setSelectedMember] = useState<{
    memberId: string;
    displayName: string;
    relationship?: string;
  } | null>(null);

  const [vitalType, setVitalType] = useState<VitalType>('blood_pressure');
  const [measuredAt, setMeasuredAt] = useState<Date>(new Date());

  // Input Values
  const [weight, setWeight] = useState('');
  const [height, setHeight] = useState('');
  const [systolicBp, setSystolicBp] = useState('');
  const [diastolicBp, setDiastolicBp] = useState('');
  const [bloodGlucose, setBloodGlucose] = useState('');
  const [glucoseState, setGlucoseState] = useState<GlucoseState>('fasting');
  const [temperature, setTemperature] = useState('');
  const [heartRate, setHeartRate] = useState('');
  const [spo2, setSpo2] = useState('');
  const [customVitalName, setCustomVitalName] = useState('');
  const [customVitalValue, setCustomVitalValue] = useState('');
  const [notes, setNotes] = useState('');

  const [loading, setLoading] = useState(false);

  // 3 phương thức: Nhập tay | Nói AI | Chụp ảnh AI
  const [inputMode, setInputMode] = useState<VitalInputMode>('manual');
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [isListeningLive, setIsListeningLive] = useState(false);
  const [listenSeconds, setListenSeconds] = useState(0);
  const [aiExtracting, setAiExtracting] = useState(false);
  const [aiStatusBanner, setAiStatusBanner] = useState<string | null>(null);
  const [capturedImageUri, setCapturedImageUri] = useState<string | null>(null);

  const webSpeechRef = useRef<any>(null);
  const listenTimerRef = useRef<any>(null);
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  // Pickers
  const [pickerType, setPickerType] = useState<'member' | 'date' | 'time' | null>(null);
  const [tempHour, setTempHour] = useState('08');
  const [tempMinute, setTempMinute] = useState('00');

  // Sync active member
  useEffect(() => {
    if (activeMember && canOperateMember(activeMember)) {
      setSelectedMember({
        memberId: activeMember.memberId,
        displayName: activeMember.displayName,
        relationship: activeMember.relationship || activeMember.role,
      });
    } else if (operableFamilies && operableFamilies.length > 0) {
      setSelectedMember({
        memberId: operableFamilies[0].member_id,
        displayName: operableFamilies[0].display_name,
        relationship: operableFamilies[0].relationship || operableFamilies[0].role,
      });
    } else {
      setSelectedMember(null);
    }
  }, [activeMember, operableFamilies, visible, canOperateMember]);

  // Clean-up voice recorder when modal hides
  useEffect(() => {
    if (!visible) {
      setLoading(false);
      stopLiveListeningSilently();
    }
  }, [visible]);

  const stopLiveListeningSilently = async () => {
    if (listenTimerRef.current) {
      clearInterval(listenTimerRef.current);
      listenTimerRef.current = null;
    }
    if (webSpeechRef.current) {
      try {
        webSpeechRef.current.stop();
      } catch {}
      webSpeechRef.current = null;
    }
    try {
      if (audioRecorder.isRecording) {
        await audioRecorder.stop();
      }
    } catch {}
    setIsListeningLive(false);
    setListenSeconds(0);
  };

  // Pre-fill initialData or reset on open
  useEffect(() => {
    if (visible) {
      setLoading(false);
      if (initialData) {
        const sys = initialData.systolic_bp || initialData.systolicBp;
        const dia = initialData.diastolic_bp || initialData.diastolicBp;
        const glu = initialData.blood_glucose || initialData.bloodGlucose;
        const hr = initialData.heart_rate || initialData.heartRate;
        const sp = initialData.spo2 ?? initialData.spO2;
        const w = initialData.weight;
        const h = initialData.height;
        const t = initialData.temperature;
        const cName = initialData.custom_vital_name || (initialData as any).customVitalName;
        const cVal = initialData.custom_vital_value || (initialData as any).customVitalValue;

        setSystolicBp(sys ? String(sys) : '');
        setDiastolicBp(dia ? String(dia) : '');
        setBloodGlucose(glu !== undefined && glu !== null ? String(glu) : '');
        if (initialData.glucose_state || initialData.glucoseState) {
          setGlucoseState((initialData.glucose_state || initialData.glucoseState) as GlucoseState);
        }
        setHeartRate(hr !== undefined && hr !== null ? String(hr) : '');
        setSpo2(sp !== undefined && sp !== null ? String(sp) : '');
        setWeight(w ? String(w) : '');
        setHeight(h ? String(h) : '');
        setTemperature(t ? String(t) : '');

        const memId = initialData.family_member_id || (initialData as any).familyMemberId;
        if (memId && families.length > 0) {
          const foundMem = families.find((f) => f.member_id === memId);
          if (foundMem) {
            setSelectedMember({
              memberId: foundMem.member_id,
              displayName: foundMem.display_name,
              relationship: foundMem.relationship || foundMem.role,
            });
          }
        }
        setCustomVitalName(cName || '');
        setCustomVitalValue(cVal || '');
        setNotes(initialData.notes || '');

        if (cName) {
          setVitalType('other');
        } else if (sys || dia) {
          setVitalType('blood_pressure');
        } else if (glu !== undefined && glu !== null) {
          setVitalType('blood_glucose');
        } else if (hr !== undefined && hr !== null) {
          setVitalType('heart_rate');
        } else if (sp !== undefined && sp !== null) {
          setVitalType('spo2');
        } else if (w) {
          setVitalType('weight');
        } else if (h) {
          setVitalType('height');
        } else if (t) {
          setVitalType('temperature');
        }

        const mAt = initialData.measured_at || initialData.measuredAt;
        if (mAt) {
          const parsed = new Date(mAt);
          if (!isNaN(parsed.getTime())) setMeasuredAt(parsed);
        }
      } else {
        setSystolicBp('');
        setDiastolicBp('');
        setBloodGlucose('');
        setHeartRate('');
        setSpo2('');
        setWeight('');
        setHeight('');
        setTemperature('');
        setCustomVitalName('');
        setCustomVitalValue('');
        setNotes('');
        setMeasuredAt(new Date());
      }
      setInputMode('manual');
      setVoiceTranscript('');
      setAiStatusBanner(null);
      setCapturedImageUri(null);
    }
  }, [initialData, visible]);

  // AI Voice & Camera extraction handler
  const applyExtractedVitalsToForm = (
    extracted?: ParsedHealthLogResult['extractedVitals'],
    clinicalNote?: string,
    source: 'voice' | 'camera' = 'voice'
  ) => {
    if (!extracted) return false;

    let filledCount = 0;
    if (extracted.systolicBp) {
      setSystolicBp(String(extracted.systolicBp));
      filledCount++;
    }
    if (extracted.diastolicBp) {
      setDiastolicBp(String(extracted.diastolicBp));
      filledCount++;
    }
    if (extracted.heartRate) {
      setHeartRate(String(extracted.heartRate));
      filledCount++;
    }
    if (extracted.bloodGlucose !== undefined && extracted.bloodGlucose !== null) {
      setBloodGlucose(String(extracted.bloodGlucose));
      if (extracted.glucoseState) {
        setGlucoseState(extracted.glucoseState === 'after_meal' ? 'after_meal' : 'fasting');
      }
      filledCount++;
    }
    if (extracted.spO2 !== undefined && extracted.spO2 !== null) {
      setSpo2(String(extracted.spO2));
      filledCount++;
    }
    if (extracted.temperature !== undefined && extracted.temperature !== null) {
      setTemperature(String(extracted.temperature));
      filledCount++;
    }
    if (extracted.weight !== undefined && extracted.weight !== null) {
      setWeight(String(extracted.weight));
      filledCount++;
    }
    if (extracted.height !== undefined && extracted.height !== null) {
      setHeight(String(extracted.height));
      filledCount++;
    }

    if (filledCount > 0) {
      setAiStatusBanner(`Đã đọc thành công ${filledCount} chỉ số vào biểu mẫu!`);
      return true;
    }
    return false;
  };

  const handleToggleLiveSpeech = async () => {
    if (isListeningLive) {
      if (listenTimerRef.current) {
        clearInterval(listenTimerRef.current);
        listenTimerRef.current = null;
      }
      if (webSpeechRef.current) {
        try {
          webSpeechRef.current.stop();
        } catch {}
        webSpeechRef.current = null;
        setIsListeningLive(false);
        if (voiceTranscript.trim()) {
          const localV = extractVitalsFromTextLocal(voiceTranscript);
          applyExtractedVitalsToForm(localV, undefined, 'voice');
        }
        return;
      }
      // Dừng ghi âm trên Mobile Native (hoặc Web MediaRecorder) và gửi lên AI bóc tách
      setIsListeningLive(false);
      setAiExtracting(true);
      setAiStatusBanner(' AI đang phân tích chỉ số...');
      try {
        await audioRecorder.stop();
        const recordedUri = audioRecorder.uri || (audioRecorder as any).getStatus?.()?.url;
        if (recordedUri) {
          const audioData = await readAudioUriAsBase64(recordedUri);
          if (audioData?.base64) {
            const res = await aiAutomationService.parseAudioHealthLog(
              audioData.base64,
              audioData.mimeType,
              selectedMember?.memberId
            );
            const transcriptText =
              (res as any)?.transcript || (res as any)?.recognizedText || (res as any)?.aiPhysicianNote || '';
            if (transcriptText) {
              setVoiceTranscript(transcriptText);
            }
            if (res?.extractedVitals) {
              const ok = applyExtractedVitalsToForm(
                res.extractedVitals,
                res.clinicalNote || (res as any)?.aiPhysicianNote,
                'voice'
              );
              if (ok) return;
            }
            if (res?.clinicalNote?.includes('QUOTA_EXCEEDED')) {
              setAiStatusBanner('⚠️ AI đã hết lượt miễn phí hôm nay. Bạn có thể bấm nút micro 🎙️ trên bàn phím vào ô bên dưới để nói trực tiếp (miễn phí 100%).');
              return;
            }
          }
        }
        setAiStatusBanner('⚠️ Chưa nghe rõ chỉ số. Hãy nói lại rõ hơn hoặc dùng micro 🎙️ trên bàn phím vào ô bên dưới.');
      } catch (err) {
        console.warn('Lỗi bóc tách giọng nói:', err);
        setAiStatusBanner('⚠️ Không thể nhận diện giọng nói lúc này. Vui lòng thử lại hoặc chọn câu mẫu bên dưới.');
      } finally {
        setAiExtracting(false);
      }
      return;
    }

    // Start listening
    setAiStatusBanner('🎙️ Đang lắng nghe... Hãy nói chỉ số của bạn (VD: "Huyết áp 120 trên 80 nhịp tim 75")');
    setListenSeconds(0);
    listenTimerRef.current = setInterval(() => {
      setListenSeconds((prev) => prev + 1);
    }, 1000);

    // Web Speech API check
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        try {
          const recognition = new SpeechRecognition();
          recognition.lang = 'vi-VN';
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.onstart = () => setIsListeningLive(true);
          recognition.onresult = (event: any) => {
            let finalOrInterim = '';
            for (let i = 0; i < event.results.length; i++) {
              finalOrInterim += event.results[i][0].transcript + ' ';
            }
            const cleaned = finalOrInterim.trim();
            if (cleaned) {
              setVoiceTranscript(cleaned);
              const localV = extractVitalsFromTextLocal(cleaned);
              if (localV && Object.keys(localV).length > 0) {
                applyExtractedVitalsToForm(localV, undefined, 'voice');
              }
            }
          };
          recognition.onerror = () => {
            setIsListeningLive(false);
            if (listenTimerRef.current) clearInterval(listenTimerRef.current);
          };
          recognition.onend = () => {
            setIsListeningLive(false);
            if (listenTimerRef.current) clearInterval(listenTimerRef.current);
          };
          webSpeechRef.current = recognition;
          recognition.start();
          return;
        } catch {}
      }
    }

    // Mobile mic recording fallback
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        if (listenTimerRef.current) clearInterval(listenTimerRef.current);
        setAiStatusBanner('⚠️ Vui lòng cấp quyền Micro để dùng tính năng nhận diện giọng nói.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setIsListeningLive(true);
    } catch {
      if (listenTimerRef.current) clearInterval(listenTimerRef.current);
      setIsListeningLive(false);
      setAiStatusBanner('💡 Bạn có thể nhập nhanh vào ô bên dưới để AI tự động điền.');
    }
  };

  const handleProcessMeterPhoto = async (mode: 'camera' | 'gallery') => {
    const photo = mode === 'camera' ? await takePhotoWithCamera() : await pickPhotoFromGallery();
    if (!photo || !photo.base64) return;

    setCapturedImageUri(photo.uri);
    setAiExtracting(true);
    setAiStatusBanner('🔍 AI đang đọc màn hình máy đo và bóc tách dữ liệu...');
    try {
      const res = await aiAutomationService.parseMeterImageHealthLog(
        photo.base64,
        selectedMember?.memberId
      );
      const ev = res?.extractedVitals;
      if (ev) {
        // Tự chuyển sang đúng loại chỉ số của máy đo để các ô nhập vừa điền hiển thị và lưu được
        const detectedType: VitalType | null =
          ev.systolicBp && ev.diastolicBp
            ? 'blood_pressure'
            : ev.bloodGlucose
              ? 'blood_glucose'
              : ev.spO2
                ? 'spo2'
                : ev.temperature
                  ? 'temperature'
                  : ev.weight
                    ? 'weight'
                    : ev.height
                      ? 'height'
                      : ev.heartRate
                        ? 'heart_rate'
                        : null;
        if (detectedType) setVitalType(detectedType);
        const ok = applyExtractedVitalsToForm(ev, res.clinicalNote, 'camera');
        if (ok) {
          setAiStatusBanner(`✅ Đã đọc: ${res.displayText || 'chỉ số từ máy đo'}. Vui lòng kiểm tra lại trước khi lưu.`);
        } else {
          setAiStatusBanner('⚠️ Không tìm thấy con số rõ ràng. Hãy chụp vuông góc và đủ sáng.');
        }
      } else {
        setAiStatusBanner('⚠️ Không tìm thấy con số rõ ràng. Hãy chụp vuông góc và đủ sáng.');
      }
    } catch (err: any) {
      const serverMsg = err?.response?.data?.message;
      setAiStatusBanner(`⚠️ ${serverMsg || 'Không thể phân tích ảnh lúc này. Vui lòng thử lại.'}`);
    } finally {
      setAiExtracting(false);
    }
  };

  // Submit Handler
  const handleSubmit = async () => {
    if (!selectedMember?.memberId) {
      Alert.alert('Thiếu thông tin', 'Vui lòng chọn thành viên cần đo sinh hiệu.');
      return;
    }

    if (!canOperateMember(selectedMember.memberId)) {
      Alert.alert('Chế độ chỉ xem', 'Bạn chỉ có quyền xem dữ liệu của thành viên này.');
      return;
    }

    if (vitalType === 'weight' && !weight) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập chỉ số cân nặng.');
      return;
    }
    if (vitalType === 'height' && !height) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập chỉ số chiều cao.');
      return;
    }
    if (vitalType === 'blood_pressure' && (!systolicBp || !diastolicBp)) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập đầy đủ chỉ số Tâm thu và Tâm trương.');
      return;
    }
    if (vitalType === 'blood_glucose' && !bloodGlucose) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập chỉ số đường huyết.');
      return;
    }
    if (vitalType === 'temperature' && !temperature) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập chỉ số nhiệt độ.');
      return;
    }
    if (vitalType === 'heart_rate' && !heartRate) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập chỉ số nhịp tim.');
      return;
    }
    if (vitalType === 'spo2' && !spo2) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập chỉ số SpO2.');
      return;
    }
    if (vitalType === 'other') {
      if (!customVitalName.trim()) {
        Alert.alert('Thiếu thông tin', 'Vui lòng nhập tên loại chỉ số đo.');
        return;
      }
      if (!customVitalValue.trim()) {
        Alert.alert('Thiếu thông tin', 'Vui lòng nhập kết quả / chỉ số đo.');
        return;
      }
    }

    const now = new Date();
    if (measuredAt.getTime() > now.getTime() + 60000) {
      Alert.alert('Thời gian không hợp lệ', 'Không thể ghi nhận chỉ số sinh hiệu vào ngày giờ trong tương lai.');
      return;
    }

    setLoading(true);
    try {
      const isBloodPressureWithHeartRate = vitalType === 'blood_pressure' && Boolean(heartRate.trim());
      const normalizedHeartRate = isBloodPressureWithHeartRate ? normalizeDecimalInput(heartRate) : '';
      const payload: AddVitalSignPayload = {
        familyMemberId: selectedMember.memberId,
        vitalType,
        weight: vitalType === 'weight' && weight ? Number(normalizeDecimalInput(weight)) : undefined,
        height: vitalType === 'height' && height ? Number(normalizeDecimalInput(height)) : undefined,
        systolicBp: systolicBp ? Number(normalizeDecimalInput(systolicBp)) : undefined,
        diastolicBp: diastolicBp ? Number(normalizeDecimalInput(diastolicBp)) : undefined,
        bloodGlucose: bloodGlucose ? Number(normalizeDecimalInput(bloodGlucose)) : undefined,
        glucoseState: bloodGlucose ? glucoseState : undefined,
        temperature: temperature ? Number(normalizeDecimalInput(temperature)) : undefined,
        heartRate:
          isBloodPressureWithHeartRate && !initialData?.id
            ? undefined
            : heartRate
              ? Number(normalizeDecimalInput(heartRate))
              : undefined,
        spO2: spo2 ? Number(normalizeDecimalInput(spo2)) : undefined,
        customVitalName: vitalType === 'other' ? customVitalName.trim() : undefined,
        customVitalValue: vitalType === 'other' ? customVitalValue.trim() : undefined,
        notes: notes.trim() || undefined,
        measuredAt: measuredAt.toISOString(),
      };

      if (initialData?.id) {
        await vitalsService.updateVitalSign(initialData.id, payload);
        Alert.alert('Thành công', 'Đã cập nhật chỉ số sinh hiệu thành công!');
      } else {
        await vitalsService.addVitalSign(payload);
        if (isBloodPressureWithHeartRate && normalizedHeartRate) {
          await vitalsService.addVitalSign({
            familyMemberId: selectedMember.memberId,
            vitalType: 'heart_rate',
            heartRate: Number(normalizedHeartRate),
            notes: 'Nhịp tim ghi nhận cùng lần đo huyết áp.',
            measuredAt: measuredAt.toISOString(),
          });
        }
        Alert.alert('Thành công', 'Đã lưu chỉ số sinh hiệu thành công!');
      }

      onSuccess();
      onClose();
    } catch (e: any) {
      Alert.alert('Lỗi', e?.response?.data?.message || 'Không thể lưu chỉ số sinh hiệu.');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectMember = (item: MyFamilyItem) => {
    setSelectedMember({
      memberId: item.member_id,
      displayName: item.display_name,
      relationship: item.relationship || item.role,
    });
    setActiveMember({
      memberId: item.member_id,
      displayName: item.display_name,
      familyId: item.family_id,
      familyName: item.family_name,
      role: item.role,
      relationship: item.relationship,
    });
    setPickerType(null);
  };

  // Formatters
  const formatDateISO = (d: Date): string => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const formatDateDisplay = (d: Date) => {
    const today = new Date();
    if (
      d.getDate() === today.getDate() &&
      d.getMonth() === today.getMonth() &&
      d.getFullYear() === today.getFullYear()
    ) {
      return `Hôm nay, ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    }
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  };

  const formatTimeDisplay = (d: Date) => {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  // Wheel time picker constants
  const ITEM_HEIGHT = 44;
  const hoursArray = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
  const minutesArray = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

  // Clinical Guidance Banner
  const renderClinicalBanner = () => {
    if (vitalType === 'blood_pressure') {
      const s = parseFloat(systolicBp);
      const d = parseFloat(diastolicBp);
      if (!isNaN(s) && !isNaN(d)) {
        if (s >= 180 || d >= 120) {
          return (
            <View style={[styles.clinicalCard, { backgroundColor: '#FEF2F2', borderColor: '#EF4444' }]}>
              <Text style={[styles.clinicalTitle, { color: '#B91C1C' }]}><AppIcon name="alarm-light-outline" color="#DC2626" /> Tăng huyết áp cấp cứu ({s}/{d} mmHg)</Text>
              <Text style={[styles.clinicalDesc, { color: '#991B1B' }]}>
                Chỉ số nguy kịch. Hãy ngồi nghỉ ngơi ngay tại chỗ và liên hệ cơ sở y tế gần nhất!
              </Text>
            </View>
          );
        }
        if (s >= 140 || d >= 90) {
          return (
            <View style={[styles.clinicalCard, { backgroundColor: '#FFF7ED', borderColor: '#F97316' }]}>
              <Text style={[styles.clinicalTitle, { color: '#C2410C' }]}><AppIcon name="alert-outline" color="#D97706" /> Tăng huyết áp độ 2 ({s}/{d} mmHg)</Text>
              <Text style={[styles.clinicalDesc, { color: '#9A3412' }]}>
                Huyết áp ở mức cao. Cần uống thuốc theo chỉ định của bác sĩ và đo lại sau 30 phút.
              </Text>
            </View>
          );
        }
        if (s >= 130 || d >= 80) {
          return (
            <View style={[styles.clinicalCard, { backgroundColor: '#FEFCE8', borderColor: '#EAB308' }]}>
              <Text style={[styles.clinicalTitle, { color: '#A16207' }]}><AppIcon name="lightning-bolt-outline" /> Tiền tăng huyết áp ({s}/{d} mmHg)</Text>
              <Text style={[styles.clinicalDesc, { color: '#854D0E' }]}>
                Hơi cao hơn mức tối ưu. Nên hạn chế muối, tránh căng thẳng và vận động vừa sức.
              </Text>
            </View>
          );
        }
        if (s >= 90 && d >= 60) {
          return (
            <View style={[styles.clinicalCard, { backgroundColor: '#F0FDF4', borderColor: '#22C55E' }]}>
              <Text style={[styles.clinicalTitle, { color: '#15803D' }]}><AppIcon name="check-circle-outline" color="#16A34A" /> Huyết áp lý tưởng ({s}/{d} mmHg)</Text>
              <Text style={[styles.clinicalDesc, { color: '#166534' }]}>
                Chỉ số hoàn toàn an toàn và tối ưu cho hệ tim mạch theo chuẩn WHO.
              </Text>
            </View>
          );
        }
        if (s < 90 || d < 60) {
          return (
            <View style={[styles.clinicalCard, { backgroundColor: '#F0F9FF', borderColor: '#0284C7' }]}>
              <Text style={[styles.clinicalTitle, { color: '#0369A1' }]}><AppIcon name="information-outline" /> Huyết áp thấp ({s}/{d} mmHg)</Text>
              <Text style={[styles.clinicalDesc, { color: '#075985' }]}>
                Nên uống một ly nước ấm/trà gừng và nằm nghỉ ngơi kê cao chân.
              </Text>
            </View>
          );
        }
      }
    }

    if (vitalType === 'heart_rate') {
      const hr = parseFloat(heartRate);
      if (!isNaN(hr)) {
        if (hr > 130 || hr < 48) {
          return (
            <View style={[styles.clinicalCard, { backgroundColor: '#FEF2F2', borderColor: '#EF4444' }]}>
              <Text style={[styles.clinicalTitle, { color: '#B91C1C' }]}><AppIcon name="alarm-light-outline" color="#DC2626" /> Nhịp tim bất thường ({hr} bpm)</Text>
              <Text style={[styles.clinicalDesc, { color: '#991B1B' }]}>
                Tần số nhịp tim quá nhanh hoặc quá chậm lúc nghỉ. Cần chú ý theo dõi kỹ.
              </Text>
            </View>
          );
        }
        if (hr > 100 || hr < 60) {
          return (
            <View style={[styles.clinicalCard, { backgroundColor: '#FEFCE8', borderColor: '#EAB308' }]}>
              <Text style={[styles.clinicalTitle, { color: '#A16207' }]}><AppIcon name="alert-outline" color="#D97706" /> Nhịp tim ngoài khoảng chuẩn ({hr} bpm)</Text>
              <Text style={[styles.clinicalDesc, { color: '#854D0E' }]}>
                Khoảng nhịp xoang chuẩn lúc nghỉ là 60 - 100 bpm. Nghỉ ngơi và đo lại sau 5 phút.
              </Text>
            </View>
          );
        }
        return (
          <View style={[styles.clinicalCard, { backgroundColor: '#F0FDF4', borderColor: '#22C55E' }]}>
            <Text style={[styles.clinicalTitle, { color: '#15803D' }]}><AppIcon name="check-circle-outline" color="#16A34A" /> Nhịp tim bình thường ({hr} bpm)</Text>
            <Text style={[styles.clinicalDesc, { color: '#166534' }]}>
              Nhịp tim đập đều đặn và khỏe mạnh lúc nghỉ ngơi.
            </Text>
          </View>
        );
      }
    }

    if (vitalType === 'spo2') {
      const o2 = parseFloat(spo2);
      if (!isNaN(o2)) {
        if (o2 < 90) {
          return (
            <View style={[styles.clinicalCard, { backgroundColor: '#FEF2F2', borderColor: '#EF4444' }]}>
              <Text style={[styles.clinicalTitle, { color: '#B91C1C' }]}><AppIcon name="alarm-light-outline" color="#DC2626" /> SpO2 nguy hiểm: {o2}%</Text>
              <Text style={[styles.clinicalDesc, { color: '#991B1B' }]}>
                Cảnh báo suy hô hấp nặng. Cần cho bệnh nhân thở oxy và đưa đến cơ sở y tế ngay!
              </Text>
            </View>
          );
        }
        if (o2 <= 94) {
          return (
            <View style={[styles.clinicalCard, { backgroundColor: '#FEFCE8', borderColor: '#EAB308' }]}>
              <Text style={[styles.clinicalTitle, { color: '#A16207' }]}><AppIcon name="alert-outline" color="#D97706" /> Thiếu oxy nhẹ/vừa: {o2}%</Text>
              <Text style={[styles.clinicalDesc, { color: '#854D0E' }]}>
                Ngồi thẳng, hít thở sâu, làm ấm bàn tay và kiểm tra lại vị trí kẹp cảm biến.
              </Text>
            </View>
          );
        }
        return (
          <View style={[styles.clinicalCard, { backgroundColor: '#F0FDF4', borderColor: '#22C55E' }]}>
            <Text style={[styles.clinicalTitle, { color: '#15803D' }]}><AppIcon name="check-circle-outline" color="#16A34A" /> Nồng độ oxy tối ưu ({o2}%)</Text>
            <Text style={[styles.clinicalDesc, { color: '#166534' }]}>
              Hàm lượng oxy hòa tan trong máu rất tốt (chuẩn 95% - 100%).
            </Text>
          </View>
        );
      }
    }

    if (vitalType === 'temperature') {
      const t = parseFloat(temperature);
      if (!isNaN(t)) {
        if (t >= 39.0) {
          return (
            <View style={[styles.clinicalCard, { backgroundColor: '#FEF2F2', borderColor: '#EF4444' }]}>
              <Text style={[styles.clinicalTitle, { color: '#B91C1C' }]}><AppIcon name="alarm-light-outline" color="#DC2626" /> Sốt cao nguy hiểm ({t}°C)</Text>
              <Text style={[styles.clinicalDesc, { color: '#991B1B' }]}>
                Chườm ấm, uống hạ sốt theo đơn và bù đủ nước/oresol.
              </Text>
            </View>
          );
        }
        if (t >= 37.5) {
          return (
            <View style={[styles.clinicalCard, { backgroundColor: '#FFF7ED', borderColor: '#F97316' }]}>
              <Text style={[styles.clinicalTitle, { color: '#C2410C' }]}><AppIcon name="alert-outline" color="#D97706" /> Sốt nhẹ / Thân nhiệt tăng ({t}°C)</Text>
              <Text style={[styles.clinicalDesc, { color: '#9A3412' }]}>
                Mặc đồ thoáng mát, uống nhiều nước và theo dõi lại sau 30 - 60 phút.
              </Text>
            </View>
          );
        }
        if (t >= 36.1 && t <= 37.2) {
          return (
            <View style={[styles.clinicalCard, { backgroundColor: '#F0FDF4', borderColor: '#22C55E' }]}>
              <Text style={[styles.clinicalTitle, { color: '#15803D' }]}><AppIcon name="check-circle-outline" color="#16A34A" /> Thân nhiệt bình thường ({t}°C)</Text>
              <Text style={[styles.clinicalDesc, { color: '#166534' }]}>
                Nhiệt độ cơ thể hoàn toàn khỏe mạnh và ổn định.
              </Text>
            </View>
          );
        }
      }
    }

    return null;
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.modalOverlay}
      >
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />

        <View style={styles.modalContainer}>
          {/* Top Navbar */}
          <View style={styles.navBar}>
            <TouchableOpacity onPress={onClose} style={styles.navBarBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Text style={styles.navBarCancel}>Hủy</Text>
            </TouchableOpacity>
            <Text style={styles.navBarTitle}>
              {initialData ? 'Chỉnh sửa sinh hiệu' : 'Ghi nhận sinh hiệu'}
            </Text>
            <TouchableOpacity
              onPress={handleSubmit}
              disabled={loading}
              style={styles.navBarBtn}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#0D9488" />
              ) : (
                <Text style={styles.navBarSave}>{initialData ? 'Cập nhật' : 'Lưu'}</Text>
              )}
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
            {/* THÀNH VIÊN ĐANG ĐO */}
            <View style={styles.card}>
              <TouchableOpacity
                style={styles.memberSelectorRow}
                activeOpacity={0.7}
                onPress={() => setPickerType('member')}
              >
                <View style={styles.memberAvatarCircle}>
                  <Text style={styles.memberAvatarText}>
                    {selectedMember?.displayName ? selectedMember.displayName.slice(0, 1).toUpperCase() : <AppIcon name="account-outline" />}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldSubTitle}>Thành viên đo</Text>
                  <Text style={styles.memberDisplayName} numberOfLines={1}>
                    {selectedMember?.displayName || 'Chọn thành viên'}
                  </Text>
                </View>
                <View style={styles.memberChangeBadge}>
                  <Text style={styles.memberChangeText}>Đổi ▾</Text>
                </View>
              </TouchableOpacity>
            </View>

            {/* CHỌN LOẠI CHỈ SỐ ĐO (Thanh cuộn ngang trực quan) */}
            <View style={styles.vitalTypeSection}>
              <Text style={styles.sectionTitle}>Chọn chỉ số cần đo</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.vitalTypeScroll}
              >
                {VITAL_TYPES.map((item) => {
                  const isActive = vitalType === item.key;
                  return (
                    <TouchableOpacity
                      key={item.key}
                      style={[styles.vitalPill, isActive && styles.vitalPillActive]}
                      onPress={() => setVitalType(item.key)}
                      activeOpacity={0.7}
                    >
                      <AppIcon name={item.icon} style={styles.vitalPillIcon} standalone />
                      <Text style={[styles.vitalPillLabel, isActive && styles.vitalPillLabelActive]}>
                        {withIcons(item.shortLabel)}
                      </Text>
                      {item.unit ? (
                        <Text style={[styles.vitalPillUnit, isActive && styles.vitalPillUnitActive]}>
                          {item.unit}
                        </Text>
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {/* PHƯƠNG THỨC NHẬP (Nhập tay | Nói AI | Chụp ảnh) */}
            <View style={styles.modeTabsBar}>
              <TouchableOpacity
                style={[styles.modeTabBtn, inputMode === 'manual' && styles.modeTabBtnActive]}
                onPress={() => {
                  stopLiveListeningSilently();
                  setInputMode('manual');
                }}
                activeOpacity={0.8}
              >
                <AppIcon name="pencil-outline" style={[styles.modeTabText, inputMode === 'manual' && styles.modeTabTextActive]} standalone />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modeTabBtn, inputMode === 'voice' && styles.modeTabBtnActive]}
                onPress={() => setInputMode('voice')}
                activeOpacity={0.8}
              >
                <AppIcon name="microphone-outline" style={[styles.modeTabText, inputMode === 'voice' && styles.modeTabTextActive]} standalone />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modeTabBtn, inputMode === 'camera' && styles.modeTabBtnActive]}
                onPress={() => {
                  stopLiveListeningSilently();
                  setInputMode('camera');
                  handleProcessMeterPhoto('camera');
                }}
                activeOpacity={0.8}
              >
                <AppIcon name="camera-outline" style={[styles.modeTabText, inputMode === 'camera' && styles.modeTabTextActive]} standalone />
              </TouchableOpacity>
            </View>

            {/* CHẾ ĐỘ NÓI AI */}
            {inputMode === 'voice' && (
              <View style={styles.smartModeCard}>
                <View style={styles.smartModeHeader}>
                  <Text style={styles.smartModeTitle}>Trợ lý giọng nói</Text>
                </View>

                <TouchableOpacity
                  style={[styles.liveMicBtn, isListeningLive && styles.liveMicBtnRecording]}
                  onPress={handleToggleLiveSpeech}
                  activeOpacity={0.85}
                  disabled={aiExtracting}
                >
                  <Text style={styles.liveMicEmoji}>{isListeningLive ? <AppIcon name="stop" /> : <AppIcon name="microphone-outline" />}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.liveMicTitle}>
                      {isListeningLive
                        ? `Đang nghe (${String(Math.floor(listenSeconds / 60)).padStart(2, '0')}:${String(listenSeconds % 60).padStart(2, '0')})... Bấm để dừng`
                        : 'Chạm để đọc chỉ số ngay'}
                    </Text>
                    <Text style={styles.liveMicDesc}>
                      {isListeningLive ? 'Nói xong bấm để AI tự động điền' : 'Nhận diện tự động tiếng Việt'}
                    </Text>
                  </View>
                </TouchableOpacity>

                {voiceTranscript.trim().length > 0 && (
                  <View style={styles.voiceResultBox}>
                    <Text style={styles.voiceResultLabel}>Nội dung đã nghe:</Text>
                    <Text style={styles.voiceResultText}>{voiceTranscript}</Text>
                  </View>
                )}

                {/* Ô đọc/nhập giọng nói trực tiếp qua micro bàn phím (không giới hạn lượt) */}
                <TextInput
                  style={{
                    marginTop: 10,
                    backgroundColor: '#FFFFFF',
                    borderWidth: 1,
                    borderColor: '#CBD5E1',
                    borderRadius: 10,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    fontSize: 13,
                    color: '#0F172A',
                  }}
                  placeholder="Hoặc chạm vào đây & bấm micro 🎙️ trên bàn phím để đọc..."
                  placeholderTextColor="#94A3B8"
                  value={voiceTranscript}
                  onChangeText={(txt) => {
                    setVoiceTranscript(txt);
                    const localV = extractVitalsFromTextLocal(txt);
                    if (localV && Object.keys(localV).length > 0) {
                      applyExtractedVitalsToForm(localV, undefined, 'voice');
                    }
                  }}
                />

                {/* Câu mẫu đọc nhanh */}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
                  {[
                    'Huyết áp 120 trên 80 nhịp tim 75',
                    'Đường huyết lúc đói 98',
                    'SpO2 98 nhịp tim 72',
                    'Nhiệt độ 36.7 độ',
                    'Cân nặng 62 kg chiều cao 165 cm',
                  ].map((sample, idx) => (
                    <TouchableOpacity
                      key={idx}
                      style={styles.sampleVoiceTag}
                      onPress={() => {
                        setVoiceTranscript(sample);
                        const localV = extractVitalsFromTextLocal(sample);
                        applyExtractedVitalsToForm(localV, undefined, 'voice');
                      }}
                    >
                      <Text style={styles.sampleVoiceTagText}><AppIcon name="account-voice" /> &quot;{sample}&quot;</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* CHẾ ĐỘ CHỤP ẢNH AI */}
            {inputMode === 'camera' && (
              <View style={styles.smartModeCard}>
                <View style={styles.smartModeHeader}>
                  <Text style={styles.smartModeTitle}><AppIcon name="camera-outline" /> Quét màn hình máy đo</Text>
                  <Text style={styles.voiceResultText}>
                    Chụp trực tiếp màn hình máy đo huyết áp, đường huyết, SpO2 hoặc nhiệt kế.
                  </Text>
                </View>

                <View style={styles.cameraBtnRow}>
                  <TouchableOpacity
                    style={[styles.cameraActionBtn, { backgroundColor: '#0D9488' }]}
                    onPress={() => handleProcessMeterPhoto('camera')}
                    disabled={aiExtracting}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.cameraActionBtnText}>Chụp ảnh</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.cameraActionBtn, { backgroundColor: '#0284C7' }]}
                    onPress={() => handleProcessMeterPhoto('gallery')}
                    disabled={aiExtracting}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.cameraActionBtnText}>Thư viện</Text>
                  </TouchableOpacity>
                </View>

                {aiExtracting && (
                  <View style={styles.extractingRow}>
                    <ActivityIndicator size="small" color="#0D9488" />
                    <Text style={styles.extractingText}>AI đang đọc số liệu từ ảnh...</Text>
                  </View>
                )}

                {capturedImageUri && (
                  <View style={styles.capturedPreviewWrap}>
                    <Image source={{ uri: capturedImageUri }} style={styles.capturedPreviewImg} resizeMode="cover" />
                  </View>
                )}
              </View>
            )}

            {/* Banner trạng thái bóc tách AI */}
            {aiStatusBanner && (
              <View style={styles.aiStatusBannerBox}>
                <Text style={styles.aiStatusBannerText}>{aiStatusBanner}</Text>
              </View>
            )}

            {/* KHUNG NHẬP CHỈ SỐ CHÍNH (THEO LOẠI ĐÃ CHỌN) */}
            <View style={styles.card}>
              <Text style={styles.cardHeading}>
                {withIcons(VITAL_TYPES.find((v) => v.key === vitalType)?.icon)} Nhập kết quả đo ({withIcons(VITAL_TYPES.find((v) => v.key === vitalType)?.label)})
              </Text>

              {/* 1. HUYẾT ÁP */}
              {vitalType === 'blood_pressure' && (
                <View>
                  <View style={styles.bpDualRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.inputLabel}>Tâm thu (SYS) *</Text>
                      <View style={styles.inputBoxWrap}>
                        <TextInput
                          style={styles.inputBox}
                          placeholder="mmHg"
                          placeholderTextColor="#94A3B8"
                          keyboardType="number-pad"
                          value={systolicBp}
                          onChangeText={(value) => setSystolicBp(normalizeDecimalInput(value))}
                        />

                      </View>
                    </View>

                    <Text style={styles.bpSlash}>/</Text>

                    <View style={{ flex: 1 }}>
                      <Text style={styles.inputLabel}>Tâm trương (DIA) *</Text>
                      <View style={styles.inputBoxWrap}>
                        <TextInput
                          style={styles.inputBox}
                          placeholder="mmHg"
                          placeholderTextColor="#94A3B8"
                          keyboardType="number-pad"
                          value={diastolicBp}
                          onChangeText={(value) => setDiastolicBp(normalizeDecimalInput(value))}
                        />

                      </View>
                    </View>
                  </View>

                  {/* Nhịp tim kèm theo khi đo huyết áp */}
                  <View style={{ marginTop: 12 }}>
                    <Text style={styles.inputLabel}>Nhịp tim lúc đo (PULSE - tùy chọn)</Text>
                    <View style={styles.inputBoxWrap}>
                      <TextInput
                        style={styles.inputBox}
                        placeholder="(nếu có trên màn hình máy đo)"
                        placeholderTextColor="#94A3B8"
                        keyboardType="number-pad"
                        value={heartRate}
                        onChangeText={(value) => setHeartRate(normalizeDecimalInput(value))}
                      />
                      <Text style={styles.inputUnitBadge}>bpm</Text>
                    </View>
                  </View>
                </View>
              )}

              {/* 2. NHỊP TIM */}
              {vitalType === 'heart_rate' && (
                <View>
                  <Text style={styles.inputLabel}>Tần số nhịp tim *</Text>
                  <View style={styles.inputBoxWrap}>
                    <TextInput
                      style={styles.inputBox}
                      placeholder="khoảng an toàn: 60 - 100"
                      placeholderTextColor="#94A3B8"
                      keyboardType="number-pad"
                      value={heartRate}
                      onChangeText={(value) => setHeartRate(normalizeDecimalInput(value))}
                    />
                    <Text style={styles.inputUnitBadge}>bpm</Text>
                  </View>
                </View>
              )}

              {/* 3. ĐƯỜNG HUYẾT */}
              {vitalType === 'blood_glucose' && (
                <View>
                  <Text style={styles.inputLabel}>Chỉ số đường huyết *</Text>
                  <View style={styles.inputBoxWrap}>
                    <TextInput
                      style={styles.inputBox}
                      placeholder="khoảng an toàn lúc đói: 70 - 100"
                      placeholderTextColor="#94A3B8"
                      keyboardType="decimal-pad"
                      value={bloodGlucose}
                      onChangeText={(value) => setBloodGlucose(normalizeDecimalInput(value))}
                    />
                    <Text style={styles.inputUnitBadge}>mg/dL</Text>
                  </View>

                  <Text style={[styles.inputLabel, { marginTop: 14 }]}>Thời điểm đo:</Text>
                  <View style={styles.glucoseOptionsRow}>
                    {GLUCOSE_OPTIONS.map((g) => {
                      const isGActive = glucoseState === g.key;
                      return (
                        <TouchableOpacity
                          key={g.key}
                          style={[styles.glucosePill, isGActive && styles.glucosePillActive]}
                          onPress={() => setGlucoseState(g.key)}
                          activeOpacity={0.7}
                        >
                          <AppIcon name={g.icon} style={styles.glucosePillIcon} standalone />
                          <Text style={[styles.glucosePillText, isGActive && styles.glucosePillTextActive]}>
                            {withIcons(g.label)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* 4. SPO2 */}
              {vitalType === 'spo2' && (
                <View>
                  <Text style={styles.inputLabel}>Nồng độ Oxy trong máu (SpO2) *</Text>
                  <View style={styles.inputBoxWrap}>
                    <TextInput
                      style={styles.inputBox}
                      placeholder="Khoảng an toàn: 95 - 100)"
                      placeholderTextColor="#94A3B8"
                      keyboardType="number-pad"
                      value={spo2}
                      onChangeText={(value) => setSpo2(normalizeDecimalInput(value))}
                    />
                    <Text style={styles.inputUnitBadge}>%</Text>
                  </View>
                </View>
              )}

              {/* 5. NHIỆT ĐỘ */}
              {vitalType === 'temperature' && (
                <View>
                  <Text style={styles.inputLabel}>Thân nhiệt đo được *</Text>
                  <View style={styles.inputBoxWrap}>
                    <TextInput
                      style={styles.inputBox}
                      placeholder="Khoảng an toàn: 36.1 - 37.2"
                      placeholderTextColor="#94A3B8"
                      keyboardType="decimal-pad"
                      value={temperature}
                      onChangeText={(value) => setTemperature(normalizeDecimalInput(value))}
                    />
                    <Text style={styles.inputUnitBadge}>°C</Text>
                  </View>
                </View>
              )}

              {/* 6. CÂN NẶNG & CHIỀU CAO */}
              {vitalType === 'weight' && (
                <View>
                  <Text style={styles.inputLabel}>Cân nặng cơ thể *</Text>
                  <View style={styles.inputBoxWrap}>
                    <TextInput
                      style={styles.inputBox}
                      placeholder="VD: 65.5"
                      placeholderTextColor="#94A3B8"
                      keyboardType="decimal-pad"
                      value={weight}
                      onChangeText={(value) => setWeight(normalizeDecimalInput(value))}
                    />
                    <Text style={styles.inputUnitBadge}>kg</Text>
                  </View>
                </View>
              )}

              {vitalType === 'height' && (
                <View>
                  <Text style={styles.inputLabel}>Chiều cao *</Text>
                  <View style={styles.inputBoxWrap}>
                    <TextInput
                      style={styles.inputBox}
                      placeholder="VD: 168"
                      placeholderTextColor="#94A3B8"
                      keyboardType="decimal-pad"
                      value={height}
                      onChangeText={(value) => setHeight(normalizeDecimalInput(value))}
                    />
                    <Text style={styles.inputUnitBadge}>cm</Text>
                  </View>
                </View>
              )}

              {/* 7. KHÁC / TÙY CHỈNH */}
              {vitalType === 'other' && (
                <View>
                  <Text style={styles.inputLabel}>Tên loại chỉ số đo (*)</Text>
                  <TextInput
                    style={[styles.inputBoxWrap, styles.inputBox, { paddingHorizontal: 12 }]}
                    placeholder="VD: Chu vi vòng eo, Axit Uric, Cholesterol..."
                    placeholderTextColor="#94A3B8"
                    value={customVitalName}
                    onChangeText={setCustomVitalName}
                  />

                  <Text style={[styles.inputLabel, { marginTop: 12 }]}>Kết quả / Giá trị đo (*)</Text>
                  <TextInput
                    style={[styles.inputBoxWrap, styles.inputBox, { paddingHorizontal: 12 }]}
                    placeholder="..."
                    placeholderTextColor="#94A3B8"
                    value={customVitalValue}
                    onChangeText={setCustomVitalValue}
                  />
                </View>
              )}

              {/* CẢNH BÁO SỨC KHỎE CHUẨN WHO */}
              {renderClinicalBanner()}
            </View>

            {/* THỜI GIAN & GHI CHÚ */}
            <View style={styles.card}>
              <Text style={styles.cardHeading}>Thời gian & Ghi chú</Text>

              {/* Hàng chọn ngày & giờ */}
              <View style={styles.dateTimeRow}>
                <TouchableOpacity
                  style={styles.dateTimeBtn}
                  activeOpacity={0.7}
                  onPress={() => setPickerType('date')}
                >
                  <Text style={styles.dateTimeLabel}>Ngày đo</Text>
                  <Text style={styles.dateTimeValue}>{formatDateDisplay(measuredAt)}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.dateTimeBtn}
                  activeOpacity={0.7}
                  onPress={() => {
                    const pad = (n: number) => String(n).padStart(2, '0');
                    setTempHour(pad(measuredAt.getHours()));
                    setTempMinute(pad(measuredAt.getMinutes()));
                    setPickerType('time');
                  }}
                >
                  <Text style={styles.dateTimeLabel}>Giờ đo</Text>
                  <Text style={styles.dateTimeValue}>{formatTimeDisplay(measuredAt)}</Text>
                </TouchableOpacity>
              </View>

              {/* Ghi chú */}
              <TextInput
                style={[styles.inputBoxWrap, styles.notesInput, { marginTop: 14 }]}
                placeholder="Ghi chú thêm (tùy chọn)..."
                placeholderTextColor="#94A3B8"
                multiline
                numberOfLines={2}
                value={notes}
                onChangeText={setNotes}
              />
            </View>

            {/* Nút lưu lớn ở chân form */}
            <TouchableOpacity
              style={[styles.bottomSaveBtn, loading && styles.disabledBtn]}
              onPress={handleSubmit}
              disabled={loading}
              activeOpacity={0.8}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.bottomSaveBtnText}>
                  {initialData ? 'Cập nhật' : 'Lưu'}
                </Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>

      {/* MODAL CHỌN THÀNH VIÊN */}
      <Modal visible={pickerType === 'member'} transparent animationType="fade" onRequestClose={() => setPickerType(null)}>
        <TouchableOpacity style={styles.pickerOverlay} activeOpacity={1} onPress={() => setPickerType(null)}>
          <TouchableWithoutFeedback>
            <View style={styles.pickerSheet}>
              <View style={styles.pickerHeader}>
                <Text style={styles.pickerTitle}>Chọn thành viên</Text>
                <TouchableOpacity onPress={() => setPickerType(null)}>
                  <Text style={styles.pickerCloseText}>Đóng</Text>
                </TouchableOpacity>
              </View>
              <ScrollView style={{ maxHeight: 320 }}>
                {operableFamilies.map((item) => {
                  const isSelected = selectedMember?.memberId === item.member_id;
                  return (
                    <TouchableOpacity
                      key={item.member_id}
                      style={[styles.memberPickerOption, isSelected && styles.memberPickerOptionActive]}
                      onPress={() => handleSelectMember(item)}
                    >
                      <View style={styles.memberPickerAvatar}>
                        <Text style={styles.memberPickerAvatarText}>
                          {item.display_name.slice(0, 1).toUpperCase()}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.memberPickerName, isSelected && styles.memberPickerNameActive]}>
                          {item.display_name}
                        </Text>
                        <Text style={styles.memberPickerRole}>
                          {item.relationship || item.role}
                        </Text>
                      </View>
                      {isSelected && <AppIcon name="check" style={styles.checkmarkIcon} standalone />}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* MODAL LỊCH CHỌN NGÀY ĐO */}
      <Modal visible={pickerType === 'date'} transparent animationType="slide" onRequestClose={() => setPickerType(null)}>
        <TouchableOpacity style={styles.pickerOverlay} activeOpacity={1} onPress={() => setPickerType(null)}>
          <TouchableWithoutFeedback>
            <View style={styles.pickerSheet}>
              <View style={styles.pickerHeader}>
                <Text style={styles.pickerTitle}>Chọn ngày đo</Text>
                <TouchableOpacity onPress={() => setPickerType(null)}>
                  <Text style={styles.pickerCloseText}>Đóng</Text>
                </TouchableOpacity>
              </View>
              <CalendarPicker
                value={formatDateISO(measuredAt)}
                maxDate={formatDateISO(new Date())}
                locale="vi"
                onDateChange={(dateStr) => {
                  const todayStr = formatDateISO(new Date());
                  if (dateStr > todayStr) {
                    Alert.alert('Ngày không hợp lệ', 'Không thể chọn ngày trong tương lai.');
                    return;
                  }
                  const parts = dateStr.split('-').map(Number);
                  const updated = new Date(parts[0], parts[1] - 1, parts[2], measuredAt.getHours(), measuredAt.getMinutes());
                  const now = new Date();
                  if (updated.getTime() > now.getTime()) {
                    updated.setHours(now.getHours(), now.getMinutes(), 0, 0);
                  }
                  setMeasuredAt(updated);
                  setPickerType(null);
                }}
              />
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>

      {/* MODAL CHỌN GIỜ ĐO (iPHONE WHEEL) */}
      <Modal visible={pickerType === 'time'} transparent animationType="slide" onRequestClose={() => setPickerType(null)}>
        <TouchableOpacity style={styles.pickerOverlay} activeOpacity={1} onPress={() => setPickerType(null)}>
          <TouchableWithoutFeedback>
            <View style={styles.pickerSheet}>
              <View style={styles.pickerHeader}>
                <Text style={styles.pickerTitle}>Chọn giờ đo</Text>
                <TouchableOpacity onPress={() => setPickerType(null)}>
                  <Text style={styles.pickerCloseText}>Hủy</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.alarmWheelBox}>
                <View style={styles.alarmWheelHighlight} pointerEvents="none" />
                <View style={styles.alarmWheelColumn}>
                  <ScrollView
                    snapToInterval={ITEM_HEIGHT}
                    decelerationRate="fast"
                    showsVerticalScrollIndicator={false}
                    contentOffset={{ y: (parseInt(tempHour, 10) || 0) * ITEM_HEIGHT, x: 0 }}
                    onMomentumScrollEnd={(e) => {
                      const idx = Math.min(23, Math.max(0, Math.round(e.nativeEvent.contentOffset.y / ITEM_HEIGHT)));
                      setTempHour(hoursArray[idx]);
                    }}
                    contentContainerStyle={{ paddingVertical: ITEM_HEIGHT * 2 }}
                  >
                    {hoursArray.map((h) => (
                      <TouchableOpacity key={h} style={styles.alarmWheelItem} onPress={() => setTempHour(h)}>
                        <Text style={[styles.alarmWheelItemText, tempHour === h && styles.alarmWheelItemTextSelected]}>
                          {h}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>

                <Text style={styles.alarmWheelSeparator}>:</Text>

                <View style={styles.alarmWheelColumn}>
                  <ScrollView
                    snapToInterval={ITEM_HEIGHT}
                    decelerationRate="fast"
                    showsVerticalScrollIndicator={false}
                    contentOffset={{ y: (parseInt(tempMinute, 10) || 0) * ITEM_HEIGHT, x: 0 }}
                    onMomentumScrollEnd={(e) => {
                      const idx = Math.min(59, Math.max(0, Math.round(e.nativeEvent.contentOffset.y / ITEM_HEIGHT)));
                      setTempMinute(minutesArray[idx]);
                    }}
                    contentContainerStyle={{ paddingVertical: ITEM_HEIGHT * 2 }}
                  >
                    {minutesArray.map((m) => (
                      <TouchableOpacity key={m} style={styles.alarmWheelItem} onPress={() => setTempMinute(m)}>
                        <Text style={[styles.alarmWheelItemText, tempMinute === m && styles.alarmWheelItemTextSelected]}>
                          {m}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              </View>

              <TouchableOpacity
                style={styles.confirmAlarmBtn}
                onPress={() => {
                  const updated = new Date(measuredAt);
                  updated.setHours(Number(tempHour), Number(tempMinute), 0, 0);
                  const now = new Date();
                  if (updated.getTime() > now.getTime()) {
                    Alert.alert('Giờ không hợp lệ', 'Không thể chọn giờ này.');
                    return;
                  }
                  setMeasuredAt(updated);
                  setPickerType(null);
                }}
              >
                <Text style={styles.confirmAlarmBtnText}>Xác nhận ({tempHour}:{tempMinute})</Text>
              </TouchableOpacity>
            </View>
          </TouchableWithoutFeedback>
        </TouchableOpacity>
      </Modal>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  modalContainer: {
    backgroundColor: colors.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '92%',
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
    overflow: 'hidden',
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  navBarBtn: {
    minWidth: 48,
    alignItems: 'center',
  },
  navBarTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  navBarCancel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  navBarSave: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.primary,
  },
  scrollView: {
    flexGrow: 0,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 24,
    gap: 14,
  },

  // Cards
  card: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: 16,
  },
  cardHeading: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
    marginBottom: 12,
  },

  // Member Row
  memberSelectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  memberAvatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberAvatarText: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.primaryDark,
  },
  fieldSubTitle: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '600',
    marginBottom: 2,
  },
  memberDisplayName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  memberChangeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: colors.surfaceSecondary,
  },
  memberChangeText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },

  // Vital Type Horizontal Scroll
  vitalTypeSection: {
    marginTop: -2,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  vitalTypeScroll: {
    gap: 8,
    paddingRight: 10,
  },
  vitalPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  vitalPillActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
    borderWidth: 1,
  },
  vitalPillIcon: {
    fontSize: 16,
  },
  vitalPillLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  vitalPillLabelActive: {
    color: colors.primary,
    fontWeight: '800',
  },
  vitalPillUnit: {
    fontSize: 11,
    color: colors.textMuted,
  },
  vitalPillUnitActive: {
    color: colors.primary,
  },

  // Mode Tabs Bar
  modeTabsBar: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSecondary,
    borderRadius: 12,
    padding: 3,
  },
  modeTabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeTabBtnActive: {
    backgroundColor: colors.surface,
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  modeTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  modeTabTextActive: {
    color: colors.primary,
    fontWeight: '800',
  },

  // Smart Mode Cards (Voice & Camera)
  smartModeCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: 14,
  },
  smartModeHeader: {
    marginBottom: 10,
  },
  smartModeTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
    marginBottom: 2,
  },

  liveMicBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    gap: 10,
  },
  liveMicBtnRecording: {
    backgroundColor: colors.error,
  },
  liveMicEmoji: {
    fontSize: 22,
  },
  liveMicTitle: {
    color: colors.textInverted,
    fontSize: 13,
    fontWeight: '700',
  },
  liveMicDesc: {
    color: colors.primaryLight,
    fontSize: 11,
    marginTop: 1,
  },
  voiceResultBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.background,
  },
  voiceResultLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 2,
  },
  voiceResultText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  sampleVoiceTag: {
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginRight: 6,
  },
  sampleVoiceTagText: {
    fontSize: 11,
    color: colors.primaryDark,
    fontWeight: '600',
  },
  cameraBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cameraActionBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraActionBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  extractingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    backgroundColor: colors.primaryLight,
    padding: 10,
    borderRadius: 10,
  },
  extractingText: {
    fontSize: 12,
    color: colors.primaryDark,
    fontWeight: '600',
  },
  capturedPreviewWrap: {
    marginTop: 10,
    borderRadius: 12,
    overflow: 'hidden',
    height: 120,
    borderWidth: 0,
  },
  capturedPreviewImg: {
    width: '100%',
    height: '100%',
  },
  aiStatusBannerBox: {
    backgroundColor: colors.primaryLight,
    borderWidth: 0,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  aiStatusBannerText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
  },

  // Input Fields Styling
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 6,
  },
  inputBoxWrap: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  inputBox: {
    flex: 1,
    fontSize: 14,
    fontWeight: '400',
    color: colors.textPrimary,
    paddingVertical: 8,
  },
  inputUnitBadge: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    marginLeft: 6,
  },
  bpDualRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bpSlash: {
    fontSize: 26,
    fontWeight: '300',
    color: '#94A3B8',
    marginTop: 18,
  },
  glucoseOptionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  glucosePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  glucosePillActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  glucosePillIcon: {
    fontSize: 12,
  },
  glucosePillText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  glucosePillTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  bmiPreviewCard: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bmiPreviewLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  bmiPreviewVal: {
    fontSize: 13,
    fontWeight: '800',
  },

  // Date Time Row
  dateTimeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  dateTimeBtn: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  dateTimeLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 4,
  },
  dateTimeValue: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  notesInput: {
    minHeight: 64,
    fontSize: 14,
    fontWeight: '400',
    color: colors.textPrimary,
    textAlignVertical: 'top',
    paddingTop: 8,
  },

  // Clinical Guidance Banner
  clinicalCard: {
    marginTop: 14,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  clinicalTitle: {
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 3,
  },
  clinicalDesc: {
    fontSize: 11,
    lineHeight: 16,
  },

  // Bottom Save Button
  bottomSaveBtn: {
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  disabledBtn: {
    opacity: 0.6,
  },
  bottomSaveBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textInverted,
  },

  // Pickers Modal Sheet
  pickerOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  pickerSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    maxHeight: '80%',
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    marginBottom: 10,
  },
  pickerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  pickerCloseText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
  },
  memberPickerOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  memberPickerOptionActive: {
    backgroundColor: '#F0FDFA',
  },
  memberPickerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberPickerAvatarText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#475569',
  },
  memberPickerName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  memberPickerNameActive: {
    color: '#0D9488',
  },
  memberPickerRole: {
    fontSize: 12,
    color: '#64748B',
  },
  checkmarkIcon: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0D9488',
  },

  // Wheel Time Picker
  alarmWheelBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 220,
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    position: 'relative',
    overflow: 'hidden',
  },
  alarmWheelHighlight: {
    position: 'absolute',
    top: 88,
    left: 16,
    right: 16,
    height: 44,
    backgroundColor: '#E0F2FE',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  alarmWheelColumn: {
    flex: 1,
    height: 220,
    alignItems: 'center',
  },
  alarmWheelSeparator: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0D9488',
    marginHorizontal: 8,
    zIndex: 10,
  },
  alarmWheelItem: {
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
  },
  alarmWheelItemText: {
    fontSize: 18,
    fontWeight: '400',
    color: '#94A3B8',
  },
  alarmWheelItemTextSelected: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0D9488',
  },
  confirmAlarmBtn: {
    backgroundColor: '#0D9488',
    borderRadius: 12,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  confirmAlarmBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
