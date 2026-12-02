import React, { useState, useEffect, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  TouchableWithoutFeedback,
  Image,
  Share,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useFamily } from '../../context/FamilyContext';
import { useAuth } from '../../context/AuthContext';
import { familyService } from '../../api/family.service';
import { Button } from '../../components/common/Button';
import { InputField } from '../../components/common/InputField';
import { colors, typography, spacing, borderRadius, shadows } from '../../theme';
import { QRCodeModal } from '../../components/common/QRCodeModal';
import { CameraScannerModal } from '../../components/common/CameraScannerModal';
import { CalendarPicker } from '../../components/common/CalendarPicker';
import { FamilyMember, UserRole } from '../../types';
import { formatDateVN } from '../../utils/datetime';
import { getStandardQRCodeUrl } from '../../utils/qrcode';

import { AppIcon } from '../../components/common/AppIcon';
interface FamilyModalProps {
  visible: boolean;
  onClose: () => void;
}

export const FamilyModal: React.FC<FamilyModalProps> = ({ visible, onClose }) => {
  const { user } = useAuth();
  const { families, activeMember, selfMember, currentUserRole, setActiveMember, refreshFamilies } = useFamily();
  const [tab, setTab] = useState<'select' | 'qr' | 'join' | 'dependent' | 'create' | 'edit'>('select');

  // Form states
  const [familyName, setFamilyName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [memberDob, setMemberDob] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);

  // Roster state
  const [familyMembersRoster, setFamilyMembersRoster] = useState<FamilyMember[]>([]);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [showDependentForm, setShowDependentForm] = useState(false);

  // Edit member state
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [showDobPickerModal, setShowDobPickerModal] = useState(false);
  const [selectedManagerIds, setSelectedManagerIds] = useState<string[]>([]);

  const showAlert = (title: string, message?: string, buttons?: any[]) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (buttons && buttons.length > 1) {
        const confirmBtn = buttons.find((b) => b.style !== 'cancel') || buttons[buttons.length - 1];
        const cancelBtn = buttons.find((b) => b.style === 'cancel');
        const ok = window.confirm(`${title}\n\n${message || ''}`);
        if (ok) {
          confirmBtn?.onPress?.();
        } else {
          cancelBtn?.onPress?.();
        }
        return;
      }
      window.alert(`${title}${message ? '\n\n' + message : ''}`);
      buttons?.[0]?.onPress?.();
      return;
    }
    Alert.alert(title, message, buttons);
  };

  // Xác định chính xác vai trò Trưởng nhóm / Phó nhóm / Thành viên của tài khoản người dùng đang đăng nhập
  const effectiveUserRole: 'owner' | 'deputy' | 'member' = useMemo(() => {
    // 1. Tìm bản thân người dùng trong gia đình hiện tại
    const currentFamId = activeMember?.familyId || families.find((f) => Boolean(f.family_id))?.family_id;
    const currentSelf = Array.isArray(families)
      ? families.find(
          (f) =>
            f &&
            f.family_id === currentFamId &&
            ((user?.id && String((f as any).user_id || '').toLowerCase() === String(user.id).toLowerCase()) ||
              (selfMember?.member_id && f.member_id === selfMember.member_id))
        )
      : null;

    const myRole = currentSelf?.role || selfMember?.role || currentUserRole;
    if (myRole === 'owner') return 'owner';
    if (myRole === 'deputy') return 'deputy';
    return 'member';
  }, [currentUserRole, selfMember, activeMember?.familyId, user?.id, families]);

  // Kiểm tra quyền thao tác trên tài khoản thành viên:
  // - Trưởng nhóm: toàn quyền trên tất cả thành viên
  // - Phó nhóm: được phép thao tác trên bản thân, thành viên thường và thành viên phụ thuộc (không được sửa Trưởng nhóm hoặc Phó nhóm khác)
  // - Thành viên thường: CHỈ được xem các tài khoản khác, chỉ được chỉnh sửa bản thân hoặc người phụ thuộc được phân công quản lý
  const canOperateMember = (fam: any): boolean => {
    if (!fam) return false;
    const isSelf =
      (user?.id && fam.user_id && String(fam.user_id).toLowerCase() === String(user.id).toLowerCase()) ||
      (selfMember?.member_id && fam.member_id === selfMember.member_id);
    if (isSelf) {
      return true;
    }
    if (effectiveUserRole === 'owner') {
      return true;
    }
    if (effectiveUserRole === 'deputy') {
      return Boolean(fam.is_dependent) || fam.role === 'member';
    }
    if (fam.is_dependent) {
      const mgrIds: string[] = fam.manager_ids || [];
      const myUserId = user?.id;
      const myMemberId = selfMember?.member_id;
      const isManager =
        (myUserId && fam.managed_by === myUserId) ||
        (myMemberId && fam.managed_by === myMemberId) ||
        (myUserId && mgrIds.includes(myUserId)) ||
        (myMemberId && mgrIds.includes(myMemberId));
      return Boolean(isManager);
    }
    return false;
  };

  // Inline role modal state
  const [selectedMemberForRole, setSelectedMemberForRole] = useState<any | null>(null);
  const [transferDependentTarget, setTransferDependentTarget] = useState<any | null>(null);
  const [showTransferSuccessorModal, setShowTransferSuccessorModal] = useState(false);

  // Tách tài khoản phụ thuộc thành tài khoản riêng độc lập
  const [separateDependentTarget, setSeparateDependentTarget] = useState<any | null>(null);
  const [separateFullName, setSeparateFullName] = useState('');
  const [separateAccount, setSeparateAccount] = useState('');
  const [separatePassword, setSeparatePassword] = useState('');
  const [separateConfirmPassword, setSeparateConfirmPassword] = useState('');
  const [separateError, setSeparateError] = useState('');
  const [isSeparatingDependent, setIsSeparatingDependent] = useState(false);

  // QR Code & Camera Scanner Modal States
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [cameraScannerVisible, setCameraScannerVisible] = useState(false);
  const [showJoinCodeModal, setShowJoinCodeModal] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');

  const fetchRoster = async () => {
    if (!activeMember?.familyId) return;
    setLoadingRoster(true);
    try {
      const roster = await familyService.getFamilyMembers(activeMember.familyId);
      setFamilyMembersRoster(roster);
    } catch (e) {
      console.warn('Lỗi lấy danh sách thành viên gia đình:', e);
    } finally {
      setLoadingRoster(false);
    }
  };

  const wasVisibleRef = React.useRef(false);
  const prevHasFamilyRef = React.useRef(false);

  useEffect(() => {
    const isActualFamily = Boolean(
      activeMember?.familyId &&
      families &&
      families.length > 0 &&
      families.some((f) => Boolean(f.family_id))
    );

    if (visible) {
      const justOpened = !wasVisibleRef.current;
      const justJoinedOrCreated = !prevHasFamilyRef.current && isActualFamily;
      const justLeftOrDissolved = prevHasFamilyRef.current && !isActualFamily;

      if (justOpened || justJoinedOrCreated || justLeftOrDissolved) {
        if (!isActualFamily) {
          setTab('join');
        } else {
          fetchRoster();
          setTab('select');
        }
      }
      wasVisibleRef.current = true;
      prevHasFamilyRef.current = isActualFamily;
    } else {
      wasVisibleRef.current = false;
      prevHasFamilyRef.current = isActualFamily;
    }
  }, [visible, activeMember?.familyId, families]);

  const startEditMember = (member: any) => {
    setEditingMemberId(member.member_id || member.id);
    setDisplayName(member.display_name || member.displayName || '');
    setRelationship(member.relationship || '');
    const rawDob = member.date_of_birth || member.dateOfBirth || '';
    setMemberDob(rawDob ? String(rawDob).slice(0, 10) : '');
    setSelectedMemberForRole(null);
    setTab('edit');
  };

  const handleUpdateMember = async () => {
    if (!editingMemberId || !displayName.trim()) {
      showAlert('Lỗi', 'Vui lòng nhập tên hiển thị của thành viên.');
      return;
    }
    setLoading(true);
    try {
      await familyService.updateMember({
        memberId: editingMemberId,
        displayName: displayName.trim(),
        relationship: relationship.trim() || 'Thành viên',
        dateOfBirth: memberDob.trim() || undefined,
      });
      showAlert('Thành công', 'Đã cập nhật thông tin thành viên!');
      await refreshFamilies();
      if (activeMember?.familyId) fetchRoster();
      setTab('select');
      setEditingMemberId(null);
    } catch (e: any) {
      showAlert('Lỗi', e?.response?.data?.message || 'Không thể cập nhật thành viên.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateFamily = async () => {
    if (!familyName.trim() || !displayName.trim()) {
      showAlert('Lỗi', 'Vui lòng nhập tên gia đình và tên hiển thị.');
      return;
    }
    setLoading(true);
    try {
      const res = await familyService.createFamily({
        familyName: familyName.trim(),
        memberDisplayName: displayName.trim(),
        relationship: relationship.trim() || 'Trưởng nhóm',
      });
      showAlert('Thành công', 'Tạo không gian gia đình thành công!');
      if (res.membership && res.family) {
        setActiveMember({
          memberId: res.membership.member_id || res.membership.id,
          displayName: res.membership.display_name || displayName.trim(),
          familyId: res.family.id,
          familyName: res.family.name,
          role: 'owner',
          relationship: res.membership.relationship || 'Trưởng nhóm',
        });
      }
      await refreshFamilies();
      setTab('select');
    } catch (e: any) {
      showAlert('Lỗi', e?.response?.data?.message || 'Không thể tạo gia đình.');
    } finally {
      setLoading(false);
    }
  };

  // Auto pre-fill display name from logged in user if empty
  useEffect(() => {
    if (!displayName && user) {
      const defaultName = user.fullName || user.full_name || '';
      if (defaultName) setDisplayName(defaultName);
    }
  }, [user]);

  const handleJoinFamily = async (codeToJoin?: string) => {
    const code = codeToJoin || inviteCode;
    const nameToUse = displayName.trim() || user?.fullName || user?.full_name || 'Thành viên';
    if (!code || !code.trim()) {
      showAlert('Lỗi', 'Vui lòng nhập mã mời gia đình.');
      return;
    }
    setLoading(true);
    try {
      const res = await familyService.joinFamily({
        inviteCode: code.trim().toUpperCase(),
        displayName: nameToUse,
        relationship: relationship.trim() || 'Thành viên',
      });
      showAlert('Thành công', `Bạn đã tham gia thành công vào nhóm "${res.family?.name || 'gia đình'}" với tư cách Thành viên!`);
      if (res.membership && res.family) {
        setActiveMember({
          memberId: res.membership.member_id || res.membership.id,
          displayName: res.membership.display_name || nameToUse,
          familyId: res.family.id,
          familyName: res.family.name,
          role: 'member',
          relationship: res.membership.relationship || 'Thành viên',
        });
      }
      await refreshFamilies();
      if (res.family?.id) {
        setLoadingRoster(true);
        try {
          const roster = await familyService.getFamilyMembers(res.family.id);
          setFamilyMembersRoster(roster);
        } catch (err) {
          console.warn('Lỗi lấy danh sách thành viên sau khi gia nhập:', err);
        } finally {
          setLoadingRoster(false);
        }
      }
      setTab('select');
      setInviteCode('');
      setRelationship('');
    } catch (e: any) {
      console.error('Lỗi khi gia nhập nhóm gia đình:', e);
      showAlert('Lỗi', e?.response?.data?.message || 'Không thể gia nhập gia đình.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateDependent = async () => {
    const targetFamilyId =
      activeMember?.familyId || families.find((f) => Boolean(f.family_id))?.family_id || '';
    if (!targetFamilyId || !displayName.trim()) {
      showAlert('Lỗi', 'Vui lòng chọn không gian gia đình và nhập tên người phụ thuộc.');
      return;
    }

    const fallbackMgrId =
      user?.id ||
      selfMember?.user_id ||
      eligibleManagers[0]?.user_id ||
      eligibleManagers[0]?.member_id ||
      '';
    const effectiveManagerIds =
      selectedManagerIds.length > 0
        ? selectedManagerIds
        : fallbackMgrId
          ? [fallbackMgrId]
          : [];

    setLoading(true);
    try {
      await familyService.createDependent({
        familyId: targetFamilyId,
        displayName: displayName.trim(),
        relationship: relationship.trim() || 'Người phụ thuộc',
        dateOfBirth: memberDob.trim() || undefined,
        managerIds: effectiveManagerIds,
      });
      showAlert(
        'Thành công 🎉',
        'Thêm hồ sơ thành viên phụ thuộc thành công! Các thành viên được chọn sẽ chịu trách nhiệm quản lý hồ sơ này.'
      );
      await refreshFamilies();
      await fetchRoster();
      setDisplayName('');
      setRelationship('');
      setMemberDob('');
      const myId = user?.id || selfMember?.user_id;
      setSelectedManagerIds(myId ? [myId] : []);
      setTab('select');
    } catch (e: any) {
      showAlert('Lỗi', e?.response?.data?.message || 'Không thể tạo hồ sơ phụ thuộc.');
    } finally {
      setLoading(false);
    }
  };

  const handleAssignRole = async (targetMemberId: string, newRole: UserRole) => {
    if (!activeMember?.familyId) return;
    const target = currentFamilyMembers.find((m) => m.member_id === targetMemberId);
    if (target?.is_dependent) {
      showAlert('Không thể phân quyền', 'Thành viên phụ thuộc không thể đảm nhận chức vụ Trưởng nhóm hay Phó nhóm.');
      return;
    }
    try {
      await familyService.assignRole(activeMember.familyId, targetMemberId, newRole);
      showAlert('Thành công', `Đã phân quyền ${newRole === 'deputy' ? 'Phó nhóm' : 'Thành viên'}`);
      setSelectedMemberForRole(null);
      await refreshFamilies();
      fetchRoster();
    } catch (e: any) {
      showAlert('Lỗi', e?.response?.data?.message || 'Chỉ Trưởng nhóm mới có quyền phân quyền thành viên');
    }
  };

  const handleRemoveMember = async (targetMemberId: string, name: string, targetFamId?: string) => {
    const familyIdToUse =
      targetFamId ||
      activeMember?.familyId ||
      families.find((f) => Boolean(f.family_id))?.family_id;

    if (!familyIdToUse) {
      showAlert('Lỗi', 'Không tìm thấy thông tin nhóm gia đình.');
      return;
    }

    showAlert(
      'Xóa thành viên',
      `Bạn có chắc chắn muốn xóa thành viên "${name}" khỏi không gian gia đình?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xóa ngay',
          style: 'destructive',
          onPress: async () => {
            try {
              await familyService.removeMember(familyIdToUse, targetMemberId);
              showAlert('Thành công', `Đã xóa thành viên "${name}" khỏi không gian gia đình.`);
              setSelectedMemberForRole(null);

              // Nếu thành viên vừa bị xóa đang được chọn làm activeMember, chuyển activeMember về chính tài khoản hiện tại
              if (activeMember && (activeMember.memberId === targetMemberId || (activeMember as any).id === targetMemberId)) {
                if (selfMember) {
                  setActiveMember({
                    memberId: selfMember.member_id,
                    displayName: selfMember.display_name,
                    familyId: selfMember.family_id,
                    familyName: selfMember.family_name,
                    role: selfMember.role,
                    relationship: selfMember.relationship,
                    userId: (selfMember as any).user_id,
                    dateOfBirth: (selfMember as any).date_of_birth,
                  });
                }
              }

              await refreshFamilies();
              fetchRoster();
            } catch (e: any) {
              console.error('Lỗi khi xóa thành viên:', e);
              showAlert('Lỗi', e?.response?.data?.message || 'Không thể xóa thành viên này.');
            }
          },
        },
      ]
    );
  };

  const handleTransferOwner = async (targetMemberId: string, name: string) => {
    if (!activeMember?.familyId) return;
    const target = currentFamilyMembers.find((m) => m.member_id === targetMemberId);
    if (target?.is_dependent) {
      showAlert('Không thể chuyển giao', 'Thành viên phụ thuộc không thể đảm nhận chức vụ Trưởng nhóm.');
      return;
    }
    showAlert(
      'Chuyển nhượng quyền Trưởng nhóm',
      `Bạn có chắc chắn muốn chuyển giao toàn quyền Trưởng nhóm hệ thống cho thành viên "${name}"?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Chuyển nhượng',
          style: 'destructive',
          onPress: async () => {
            try {
              await familyService.transferOwner(activeMember.familyId!, targetMemberId);
              showAlert('Thành công', `Đã chuyển quyền Trưởng nhóm cho ${name}.`);
              setSelectedMemberForRole(null);
              await refreshFamilies();
              fetchRoster();
            } catch (e: any) {
              showAlert('Lỗi', e?.response?.data?.message || 'Không thể chuyển quyền Trưởng nhóm.');
            }
          },
        },
      ]
    );
  };

  const handleTransferDependentManager = async (newManagerMember: any) => {
    if (!activeMember?.familyId || !transferDependentTarget) return;
    const newManagerId = newManagerMember.user_id || newManagerMember.member_id;
    setLoading(true);
    try {
      await familyService.transferDependentManager(
        activeMember.familyId,
        transferDependentTarget.member_id,
        newManagerId
      );
      showAlert(
        'Thành công',
        `Đã chuyển quyền chăm sóc chính của "${transferDependentTarget.display_name}" cho ${newManagerMember.display_name}!`
      );
      setTransferDependentTarget(null);
      await refreshFamilies();
      fetchRoster();
    } catch (e: any) {
      showAlert('Lỗi', e?.response?.data?.message || 'Không thể đổi người chăm sóc chính.');
    } finally {
      setLoading(false);
    }
  };

  const handleSeparateDependent = async () => {
    if (!separateDependentTarget) return;

    setSeparateError('');
    const targetFamId =
      separateDependentTarget.family_id ||
      activeMember?.familyId ||
      families.find((f) => Boolean(f.family_id))?.family_id ||
      '';
    const targetId = separateDependentTarget.member_id || separateDependentTarget.id;

    if (!targetId) {
      setSeparateError('Không xác định được ID thành viên cần tách.');
      return;
    }

    const targetName = separateFullName.trim() || separateDependentTarget.display_name;
    const account = separateAccount.trim();
    const password = separatePassword;

    if (!account) {
      setSeparateError('Vui lòng nhập Email, Số điện thoại hoặc Tên đăng nhập.');
      return;
    }

    const normPhone = account.replace(/[\s.-]/g, '');
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account);
    const isPhone = /^\+?[0-9]{8,15}$/.test(normPhone);
    const isUsername = /^[a-zA-Z0-9._-]{3,50}$/.test(account);
    if (!isEmail && !isPhone && !isUsername) {
      setSeparateError(
        'Tên đăng nhập phải là Email hợp lệ, Số điện thoại (8-15 chữ số) hoặc Tên tài khoản (từ 3 ký tự trở lên).'
      );
      return;
    }

    if (!password || password.length < 6) {
      setSeparateError('Mật khẩu phải có độ dài ít nhất 6 ký tự.');
      return;
    }

    if (password !== separateConfirmPassword) {
      setSeparateError('Mật khẩu xác nhận không khớp. Vui lòng kiểm tra lại.');
      return;
    }

    setIsSeparatingDependent(true);
    try {
      const res = await familyService.graduateDependent({
        familyId: targetFamId,
        targetMemberId: targetId,
        account,
        password,
        fullName: targetName,
      });

      const memberName = separateDependentTarget.display_name;
      setSeparateDependentTarget(null);

      // Cập nhật ngay activeMember nếu đang chọn đúng thành viên này
      if (activeMember && (activeMember.memberId === targetId || (activeMember as any).id === targetId)) {
        setActiveMember({
          ...activeMember,
          displayName: targetName,
          role: 'member',
          userId: res.user?.id,
        });
      }

      // Làm mới danh sách gia đình và roster để cập nhật ngay trạng thái độc lập
      await refreshFamilies();
      await fetchRoster();

      showAlert(
        'Tách tài khoản thành công! 🎉',
        `Thành viên "${memberName}" giờ đây đã trở thành thành viên độc lập trong gia đình.\n\nThông tin đăng nhập:\n• Tên đăng nhập: ${account}\n• Mật khẩu: ${password}\n\nToàn bộ lịch sử sức khỏe, bệnh án, chỉ số sinh hiệu và lịch nhắc nhở đã được bảo toàn nguyên vẹn 100%! Trạng thái thành viên trong nhóm đã được cập nhật thành Thành viên độc lập.`
      );
    } catch (e: any) {
      const errMsg = e?.response?.data?.message || e?.message || 'Không thể tách tài khoản phụ thuộc. Vui lòng thử lại sau.';
      console.error('Lỗi khi tách tài khoản phụ thuộc:', e);
      setSeparateError(errMsg);
      showAlert('Không thể tách tài khoản', errMsg);
    } finally {
      setIsSeparatingDependent(false);
    }
  };

  // Tổng hợp đầy đủ thành viên của nhóm gia đình hiện tại (Lọc chính xác theo activeMember.familyId)
  const currentFamilyMembers = React.useMemo(() => {
    if (!activeMember?.familyId) return [];

    const map = new Map<string, any>();

    // 1. Lấy danh sách thành viên trong nhóm gia đình hiện tại từ roster
    familyMembersRoster.forEach((r) => {
      const id = r.member_id || (r as any).id;
      const rawMgrs =
        Array.isArray(r.manager_ids) && r.manager_ids.length > 0
          ? r.manager_ids
          : Array.isArray((r as any).managerIds) && (r as any).managerIds.length > 0
            ? (r as any).managerIds
            : r.managed_by
              ? [r.managed_by]
              : [];
      map.set(id, {
        member_id: id,
        user_id: r.user_id || (r as any).userId,
        family_id: r.family_id || activeMember.familyId,
        family_name: activeMember.familyName || 'Gia đình',
        invite_code: families.find((f) => f.family_id === activeMember.familyId)?.invite_code || '',
        display_name: r.display_name,
        role: r.role,
        is_dependent: r.is_dependent,
        managed_by: r.managed_by,
        manager_ids: rawMgrs,
        relationship: r.relationship,
        manager_name: r.manager_name,
        joined_at: (r as any).joined_at,
        date_of_birth: r.date_of_birth || (r as any).dateOfBirth,
      });
    });

    // 2. Chỉ bổ sung thông tin từ `families` nếu thuộc đúng nhóm gia đình hiện tại
    families
      .filter((f) => f.family_id === activeMember.familyId)
      .forEach((f) => {
        const fMgrs =
          Array.isArray(f.manager_ids) && f.manager_ids.length > 0
            ? f.manager_ids
            : f.managed_by
              ? [f.managed_by]
              : [];
        if (!map.has(f.member_id)) {
          map.set(f.member_id, {
            ...f,
            manager_ids: fMgrs,
          });
        } else {
          const item = map.get(f.member_id);
          if (!item.user_id && f.user_id) item.user_id = f.user_id;
          if ((!item.manager_ids || item.manager_ids.length === 0) && fMgrs.length > 0) {
            item.manager_ids = fMgrs;
          }
          if (!item.date_of_birth && f.date_of_birth) {
            item.date_of_birth = f.date_of_birth;
          }
        }
      });

    return Array.from(map.values()).sort((a, b) => {
      const aIsOwner = a.role === 'owner';
      const bIsOwner = b.role === 'owner';
      if (aIsOwner && !bIsOwner) return -1;
      if (!aIsOwner && bIsOwner) return 1;
      return 0;
    });
  }, [families, familyMembersRoster, activeMember]);

  const hasFamily = Boolean(
    activeMember?.familyId &&
    families &&
    families.length > 0 &&
    families.some((f) => Boolean(f.family_id))
  );
  const currentInviteCode = families.find((f) => f.family_id === activeMember?.familyId)?.invite_code || '';
  const rawFamilyName = activeMember?.familyName || families.find((f) => f.family_id === activeMember?.familyId)?.family_name || '';
  const currentFamilyName = rawFamilyName.replace(/\s*\([^)]*\)\s*$/g, '').trim() || rawFamilyName;

  // Danh sách các thành viên hợp lệ có thể kế nhiệm chức Trưởng nhóm (Độc lập, có tài khoản riêng, không phải người phụ thuộc)
  const eligibleSuccessors = React.useMemo(() => {
    return currentFamilyMembers.filter(
      (m) => m.member_id !== activeMember?.memberId && !m.is_dependent
    );
  }, [currentFamilyMembers, activeMember?.memberId]);

  // Danh sách các thành viên có tài khoản độc lập có thể được chọn làm người quản lý thành viên phụ thuộc
  const eligibleManagers = React.useMemo(() => {
    return currentFamilyMembers.filter((m) => !m.is_dependent && (m.user_id || m.member_id));
  }, [currentFamilyMembers]);

  // Danh sách các người phụ thuộc do chính tài khoản này đang quản lý
  const myManagedDependents = React.useMemo(() => {
    const myUserId = user?.id;
    const myMemberId = selfMember?.member_id;
    return currentFamilyMembers.filter((m) => {
      if (!m.is_dependent) return false;
      const mgrIds: string[] = m.manager_ids || [];
      return (
        (myUserId && m.managed_by === myUserId) ||
        (myMemberId && m.managed_by === myMemberId) ||
        (myUserId && mgrIds.includes(myUserId)) ||
        (myMemberId && mgrIds.includes(myMemberId))
      );
    });
  }, [currentFamilyMembers, user?.id, selfMember?.member_id]);

  const handleDissolveFamily = async () => {
    if (!activeMember?.familyId) return;

    // Phân loại thông báo chính xác cho từng vai trò đối tượng:
    // 1. Nếu là Thành viên:
    if (effectiveUserRole === 'member') {
      showAlert(
        'Không có quyền giải tán nhóm',
        `Bạn đang là Thành viên trong nhóm gia đình "${currentFamilyName || 'Gia đình'}". Chỉ có Trưởng nhóm mới có quyền giải tán nhóm gia đình. Nếu không muốn tiếp tục tham gia nhóm, bạn có thể chọn "Rời khỏi gia đình này".`
      );
      return;
    }

    // 2. Nếu là Phó nhóm:
    if (effectiveUserRole === 'deputy') {
      showAlert(
        'Không có quyền giải tán nhóm',
        `Bạn đang là Phó nhóm trong nhóm gia đình "${currentFamilyName || 'Gia đình'}". Quyền giải tán nhóm gia đình chỉ thuộc về Trưởng nhóm. Nếu không muốn tiếp tục quản lý nhóm, bạn có thể chọn "Rời khỏi gia đình này".`
      );
      return;
    }

    // 3. Nếu là Trưởng nhóm (owner):
    const isSoleMember = eligibleSuccessors.length === 0;

    showAlert(
      'Giải tán nhóm gia đình',
      isSoleMember
        ? `Bạn là thành viên duy nhất. Khi giải tán, nhóm gia đình "${currentFamilyName}" sẽ bị xóa hoàn toàn khỏi hệ thống. Toàn bộ dữ liệu cá nhân của bạn vẫn được bảo toàn nguyên vẹn.`
        : `CẢNH BÁO: Bạn đang là Trưởng nhóm. Việc giải tán sẽ hủy toàn bộ nhóm gia đình "${currentFamilyName}" đối với TẤT CẢ các thành viên. Toàn bộ dữ liệu cá nhân của từng thành viên vẫn được bảo toàn nguyên vẹn trên hệ thống.`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: isSoleMember ? 'Xác nhận xóa nhóm' : 'Giải tán ngay',
          style: 'destructive',
          onPress: async () => {
            setLoading(true);
            try {
              const res = await familyService.dissolveFamily(activeMember.familyId!);
              showAlert('Thành công', res.message || 'Đã giải tán nhóm gia đình thành công. Dữ liệu cá nhân của bạn được bảo toàn.');
              setActiveMember(null);
              await refreshFamilies();
              onClose();
            } catch (e: any) {
              showAlert('Không có quyền', e?.response?.data?.message || 'Chỉ có Trưởng nhóm mới có quyền giải tán nhóm gia đình.');
            } finally {
              setLoading(false);
            }
          },
        },
      ]
    );
  };

  const executeTransferAndLeave = async (successor: any) => {
    const familyIdToLeave =
      activeMember?.familyId ||
      families.find((f) => Boolean(f.family_id))?.family_id;

    if (!familyIdToLeave) {
      showAlert('Lỗi', 'Không tìm thấy thông tin nhóm gia đình.');
      return;
    }
    const successorId = successor.member_id || successor.id;
    setLoading(true);
    try {
      const res = await familyService.leaveFamily(familyIdToLeave, successorId);
      showAlert(
        'Thành công',
        res.message || `Đã chuyển giao quyền Trưởng nhóm cho "${successor.display_name}" và rời khỏi nhóm gia đình thành công. Dữ liệu cá nhân của bạn được bảo toàn.`
      );
      setShowTransferSuccessorModal(false);
      setActiveMember(null);
      await refreshFamilies();
      onClose();
    } catch (e: any) {
      console.error('Lỗi khi rời nhóm:', e);
      showAlert('Lỗi', e?.response?.data?.message || 'Không thể hoàn tất chuyển quyền và rời nhóm.');
    } finally {
      setLoading(false);
    }
  };

  const handleLeaveFamily = async () => {
    const familyIdToLeave =
      activeMember?.familyId ||
      families.find((f) => Boolean(f.family_id))?.family_id;

    if (!familyIdToLeave) {
      showAlert('Lỗi', 'Không tìm thấy thông tin nhóm gia đình để rời.');
      return;
    }

    // 1. Nếu tài khoản có chức vụ Thành viên (hoặc Phó nhóm): Chỉ cần hiển thị thông báo xác nhận rời nhóm
    if (effectiveUserRole !== 'owner') {
      showAlert(
        'Xác nhận rời nhóm',
        `Bạn có chắc chắn muốn rời khỏi nhóm gia đình "${currentFamilyName || 'Gia đình'}" không?`,
        [
          { text: 'Hủy', style: 'cancel' },
          {
            text: 'Xác nhận rời',
            style: 'destructive',
            onPress: async () => {
              setLoading(true);
              try {
                const res = await familyService.leaveFamily(familyIdToLeave);
                showAlert('Thành công', res.message || 'Đã rời khỏi nhóm gia đình thành công.');
                setActiveMember(null);
                await refreshFamilies();
                onClose();
              } catch (e: any) {
                console.error('Lỗi rời nhóm:', e);
                showAlert('Lỗi', e?.response?.data?.message || 'Không thể rời gia đình.');
              } finally {
                setLoading(false);
              }
            },
          },
        ]
      );
      return;
    }

    // 2. Nếu LÀ TRƯỞNG NHÓM:
    // Trường hợp 2A: Nhóm chỉ còn 1 mình Trưởng nhóm -> Tự động xóa/hủy nhóm hoàn toàn
    if (eligibleSuccessors.length === 0) {
      showAlert(
        'Rời nhóm & Hủy nhóm gia đình',
        `Bạn là thành viên duy nhất trong nhóm gia đình "${currentFamilyName || 'Gia đình'}". Khi bạn rời nhóm, nhóm gia đình này sẽ TỰ ĐỘNG BỊ HỦY HOÀN TOÀN.\n\nToàn bộ dữ liệu cá nhân của bạn vẫn được bảo toàn nguyên vẹn trên hệ thống.`,
        [
          { text: 'Hủy', style: 'cancel' },
          {
            text: 'Xác nhận rời & Hủy nhóm',
            style: 'destructive',
            onPress: async () => {
              setLoading(true);
              try {
                const res = await familyService.leaveFamily(familyIdToLeave);
                showAlert('Thành công', res.message || 'Đã rời và giải tán nhóm gia đình thành công. Dữ liệu của bạn được bảo toàn.');
                setActiveMember(null);
                await refreshFamilies();
                onClose();
              } catch (e: any) {
                console.error('Lỗi rời nhóm:', e);
                showAlert('Lỗi', e?.response?.data?.message || 'Không thể rời nhóm.');
              } finally {
                setLoading(false);
              }
            },
          },
        ]
      );
      return;
    }

    // Trường hợp 2B: Nhóm còn thành viên khác -> Mở Modal phân quyền (Hỗ trợ Tự động phân quyền ưu tiên Phó nhóm -> Thành viên, hoặc chọn thủ công)
    setShowTransferSuccessorModal(true);
  };

  const handleCopyInviteCode = (code: string) => {
    if (!code) return;
    showAlert('Đã sao chép', `Đã sao chép mã mời: ${code}`);
  };

  const handleShareInviteCode = async (famName: string, code: string) => {
    if (!code) return;
    try {
      await Share.share({
        message: `Tham gia nhóm gia đình "${famName}" trên Family Health Assistant với mã mời: ${code}`,
        title: 'Mã mời gia đình',
      });
    } catch (e) {
      console.warn('Lỗi chia sẻ mã:', e);
    }
  };

  const renderMemberFormFields = (
    nameLabel: string,
    namePlaceholder: string,
    relationshipPlaceholder: string
  ) => (
    <>
      <InputField
        label={nameLabel}
        placeholder={namePlaceholder}
        value={displayName}
        onChangeText={setDisplayName}
      />

      {/* Ô quan hệ gia đình (không bắt buộc, để trống có mặc định) */}
      <InputField
        label="Quan hệ gia đình"
        placeholder={relationshipPlaceholder}
        value={relationship}
        onChangeText={setRelationship}
      />

      {/* Chọn nhanh quan hệ hiển thị ngay dưới ô quan hệ gia đình */}
      <View style={{ marginTop: -8, marginBottom: 14 }}>
        <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary, marginBottom: 6 }}>
          Chọn nhanh quan hệ:
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {['Bố', 'Mẹ', 'Con', 'Vợ', 'Chồng', 'Ông', 'Bà', 'Cháu', 'Anh', 'Chị', 'Em'].map((rel) => {
            const isSelected = relationship === rel;
            return (
              <TouchableOpacity
                key={rel}
                onPress={() => setRelationship(isSelected ? '' : rel)}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 16,
                  backgroundColor: isSelected ? colors.primary : '#F3F4F6',
                  borderWidth: 1,
                  borderColor: isSelected ? colors.primary : '#E5E7EB',
                }}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: isSelected ? '700' : '500',
                    color: isSelected ? '#FFFFFF' : '#374151',
                  }}
                >
                  {rel}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Chọn ngày sinh - Tái sử dụng CalendarPicker trực quan */}
      <View style={styles.dobFieldContainer}>
        <View style={styles.dobFieldHeader}>
          <Text style={styles.dobFieldLabel}>Ngày sinh</Text>
          {memberDob ? (
            <TouchableOpacity onPress={() => setMemberDob('')} activeOpacity={0.7}>
              <Text style={styles.dobClearText}>Bỏ chọn ngày sinh</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <TouchableOpacity
          style={styles.dobSelectorBtn}
          onPress={() => setShowDobPickerModal(true)}
          activeOpacity={0.7}
        >
          <View style={styles.dobSelectorLeft}>
            <Text
              style={[
                styles.dobSelectorText,
                !memberDob && styles.dobSelectorPlaceholder,
              ]}
            >
              {memberDob ? formatDateVN(memberDob) : 'Chọn ngày sinh (Tùy chọn)'}
            </Text>
          </View>
          <AppIcon name="calendar-month-outline" style={{ fontSize: 16 }} standalone />
        </TouchableOpacity>
      </View>
    </>
  );

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <TouchableOpacity
        style={styles.overlay}
        activeOpacity={1}
        onPress={onClose}
      >
        <TouchableWithoutFeedback>
          <View style={styles.container}>
            <View style={styles.header}>
              <Text style={styles.headerTitle}>Quản lý Không gian Gia đình</Text>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <AppIcon name="close" style={styles.closeText} standalone />
              </TouchableOpacity>
            </View>

            {/* THÔNG TIN NHÓM GIA ĐÌNH HOẶC THÔNG BÁO CHƯA CÓ NHÓM */}
            {hasFamily ? (
              <View style={styles.groupBanner}>
                <View style={styles.groupBannerRow}>
                  <View style={styles.groupIconCircle}>
                    <AppIcon name="home-outline" style={styles.groupIconText} standalone />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.groupBannerTitle}>
                      {currentFamilyName || 'Gia đình của tôi'}
                    </Text>
                  </View>
                </View>
              </View>
            ) : (
              <View style={styles.unjoinedBanner}>
                <View style={styles.unjoinedIconCircle}>
                  <AppIcon name="account-group-outline" style={styles.unjoinedIconText} standalone />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.unjoinedBannerTitle}>Chưa có nhóm gia đình</Text>
                  <Text style={styles.unjoinedBannerSub}>
                    Bạn có thể tạo nhóm mới hoặc nhập mã mời / quét QR để vào nhóm người thân.
                  </Text>
                </View>
              </View>
            )}

            {/* THANH CHỨC NĂNG: Khi chưa có nhóm -> CHỈ HIỆN 2 CHỨC NĂNG (Tham gia nhóm / Tạo nhóm mới) */}
            {!hasFamily ? (
              <View style={styles.tabRowTwo}>
                <TouchableOpacity
                  style={[styles.tabBtnTwo, tab === 'join' && styles.tabBtnActive]}
                  onPress={() => {
                    setInviteCode('');
                    setDisplayName(user?.fullName || user?.full_name || '');
                    setRelationship('');
                    setTab('join');
                  }}
                >
                  <Text style={[styles.tabTextTwo, tab === 'join' && styles.tabTextActive]}>
                    <AppIcon name="cellphone-arrow-down" /> Tham gia nhóm
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.tabBtnTwo, tab === 'create' && styles.tabBtnActive]}
                  onPress={() => {
                    setFamilyName('');
                    setDisplayName(user?.fullName || user?.full_name || '');
                    setRelationship('');
                    setTab('create');
                  }}
                >
                  <Text style={[styles.tabTextTwo, tab === 'create' && styles.tabTextActive]}>
                    <AppIcon name="plus" /> Tạo nhóm mới
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.tabBarWrapper}>
                <View style={styles.tabRowThree}>
                  <TouchableOpacity
                    style={[styles.tabBtnThree, tab === 'select' && styles.tabBtnActive]}
                    onPress={() => setTab('select')}
                  >
                    <Text style={[styles.tabTextThree, tab === 'select' && styles.tabTextActive]}>
                      <AppIcon name="account-group-outline" /> Thành viên ({currentFamilyMembers.length})
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.tabBtnThree, tab === 'qr' && styles.tabBtnActive]}
                    onPress={() => setTab('qr')}
                  >
                    <Text style={[styles.tabTextThree, tab === 'qr' && styles.tabTextActive]}>
                      <AppIcon name="cellphone" /> Mã QR nhóm
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.tabBtnThree, tab === 'dependent' && styles.tabBtnActive]}
                    onPress={() => {
                      setDisplayName('');
                      setRelationship('');
                      setMemberDob('');
                      setShowDependentForm(false);
                      const myId = user?.id || selfMember?.user_id;
                      setSelectedManagerIds(myId ? [myId] : []);
                      setTab('dependent');
                    }}
                  >
                    <Text style={[styles.tabTextThree, tab === 'dependent' && styles.tabTextActive]}>
                      <AppIcon name="baby-face-outline" /> Người phụ thuộc
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <ScrollView style={styles.content}>
              {tab === 'select' && (
                <View style={styles.section}>
                  <View style={styles.listHeaderRow}>
                    <Text style={styles.sectionTitle}>Tất cả thành viên trong nhóm gia đình:</Text>
                    {loadingRoster ? <ActivityIndicator size="small" color={colors.primary} /> : null}
                  </View>

                  {currentFamilyMembers.length === 0 ? (
                    <View style={styles.emptyBox}>
                      <Text style={styles.emptyText}>Bạn chưa tham gia không gian gia đình nào.</Text>
                      <Button title="Tạo gia đình mới" onPress={() => setTab('create')} size="sm" style={styles.mtSm} />
                    </View>
                  ) : (
                    currentFamilyMembers.map((fam) => {
                      const isSelected = activeMember?.memberId === fam.member_id;
                      const isOwner = fam.role === 'owner' || (fam.relationship || '').includes('Trưởng nhóm');
                      const isDeputy = !isOwner && (fam.role === 'deputy' || fam.role === 'caregiver' || (fam.relationship || '').includes('Phó nhóm'));
                      const isDependent = Boolean(fam.is_dependent);

                      // Tên hiển thị sạch sẽ theo đúng yêu cầu
                      const titleText = fam.display_name;
                      const roleBadgeLabel = isOwner
                        ? 'Trưởng nhóm'
                        : isDeputy
                          ? 'Phó nhóm'
                          : isDependent
                            ? 'Phụ thuộc'
                            : 'Thành viên';

                      const relText = fam.relationship || (isOwner ? 'Trưởng nhóm' : isDeputy ? 'Phó nhóm' : 'Thành viên');

                      return (
                        <TouchableOpacity
                          key={fam.member_id}
                          style={[
                            styles.memberCard,
                            isDependent && styles.memberCardDependent,
                            isSelected && (isDependent ? styles.memberCardDependentSelected : styles.memberCardSelected),
                          ]}
                          onPress={() => {
                            setActiveMember({
                              memberId: fam.member_id,
                              displayName: fam.display_name,
                              familyId: fam.family_id,
                              familyName: fam.family_name,
                              role: fam.role,
                              relationship: fam.relationship,
                              userId: fam.user_id,
                              dateOfBirth: fam.date_of_birth,
                              isDependent: fam.is_dependent,
                              managedBy: fam.managed_by,
                              managerIds: fam.manager_ids || fam.managerIds,
                            });
                            onClose();
                          }}
                          activeOpacity={0.8}
                        >
                          {/* Avatar */}
                          <View
                            style={[
                              styles.avatar,
                              isDependent && styles.avatarDependent,
                              isOwner && styles.avatarOwner,
                              isDeputy && styles.avatarDeputy,
                            ]}
                          >
                            <Text style={styles.avatarText}>
                              {fam.display_name ? fam.display_name.trim().charAt(0).toUpperCase() : '?'}
                            </Text>
                          </View>

                          <View style={styles.memberMeta}>
                            <View style={styles.memberNameRow}>
                              <Text
                                style={[
                                  styles.memberTitle,
                                  isDependent && styles.memberTitleDependent,
                                ]}
                                numberOfLines={1}
                              >
                                {titleText}
                              </Text>

                              {isOwner && (
                                <View style={styles.badgeOwner}>
                                  <Text style={styles.badgeOwnerText}>Trưởng nhóm</Text>
                                </View>
                              )}
                              {isDeputy && (
                                <View style={styles.badgeDeputy}>
                                  <Text style={styles.badgeDeputyText}>Phó nhóm</Text>
                                </View>
                              )}
                              {isDependent && (
                                <View style={styles.badgeDependentHighlight}>
                                  <Text style={styles.badgeDependentHighlightText}>
                                    Phụ thuộc
                                  </Text>
                                </View>
                              )}
                              {isDependent && myManagedDependents.some((d) => d.member_id === fam.member_id) && (
                                <View style={styles.badgeYouManage}>
                                  <Text style={styles.badgeYouManageText}><AppIcon name="shield-check-outline" /> Bạn quản lý</Text>
                                </View>
                              )}
                              {!isOwner && !isDeputy && !isDependent && (
                                <View style={styles.badgeIndependent}>
                                  <Text style={styles.badgeIndependentText}>Thành viên</Text>
                                </View>
                              )}
                            </View>

                            <View style={styles.memberSubRow}>
                              <Text style={styles.memberSub}>
                                Mối quan hệ: <Text style={{ fontWeight: '600', color: colors.textPrimary }}>{relText}</Text>
                                {isDependent && fam.manager_name ? (
                                  <Text style={{ color: colors.textSecondary }}> • QL: {fam.manager_name}</Text>
                                ) : null}
                              </Text>
                            </View>
                          </View>

                          {/* Nút thao tác nhanh Tạo tài khoản riêng + 3 chấm tùy chọn & phân quyền thành viên */}
                          {canOperateMember(fam) ? (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              {isDependent && (
                                <TouchableOpacity
                                  style={{
                                    backgroundColor: '#DBEAFE',
                                    borderColor: '#60A5FA',
                                    borderWidth: 1,
                                    paddingHorizontal: 8,
                                    paddingVertical: 5,
                                    borderRadius: 8,
                                  }}
                                  onPress={(e) => {
                                    e.stopPropagation();
                                    setSeparateDependentTarget(fam);
                                    setSeparateFullName(fam.display_name || '');
                                    setSeparateAccount('');
                                    setSeparatePassword('');
                                    setSeparateConfirmPassword('');
                                    setSeparateError('');
                                  }}
                                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                                >
                                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#1D4ED8' }}>
                                    <AppIcon name="rocket-launch-outline" /> Tạo TK
                                  </Text>
                                </TouchableOpacity>
                              )}
                              <TouchableOpacity
                                style={styles.settingsRoleBtn}
                                onPress={(e) => {
                                  e.stopPropagation();
                                  setSelectedMemberForRole(fam);
                                }}
                                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                              >
                                <Text style={styles.settingsRoleBtnText}>⋮</Text>
                              </TouchableOpacity>
                            </View>
                          ) : (
                            <View style={styles.viewOnlyBadge}>
                              <Text style={styles.viewOnlyBadgeText}><AppIcon name="eye-outline" /> Chỉ xem</Text>
                            </View>
                          )}
                        </TouchableOpacity>
                      );
                    })
                  )}

                  {/* Thao tác Rời nhóm / Giải tán nhóm ở chân danh sách */}
                  <View style={styles.roleActionBox}>
                    {effectiveUserRole === 'owner' ? (
                      eligibleSuccessors.length === 0 ? (
                        // Trưởng nhóm là thành viên độc lập duy nhất -> Chỉ hiển thị DUY NHẤT nút Giải tán nhóm
                        <View style={{ width: '100%' }}>
                          <Button
                            title="Giải tán nhóm gia đình"
                            variant="outline"
                            onPress={handleDissolveFamily}
                            style={{ borderColor: colors.error }}
                            textStyle={{ color: colors.error }}
                          />
                          <Text style={styles.controlDesc}>
                            Bạn là thành viên duy nhất. Giải tán nhóm sẽ xóa hoàn toàn không gian gia đình này.
                          </Text>
                        </View>
                      ) : (
                        // Trưởng nhóm có nhiều người -> Cho phép Rời nhóm (bàn giao quyền) hoặc Giải tán nhóm
                        <View style={{ width: '100%', gap: spacing.xs }}>
                          <Button
                            title="Rời khỏi gia đình này"
                            variant="outline"
                            onPress={handleLeaveFamily}
                          />
                          <View style={{ marginTop: spacing.xs }}>
                            <Button
                              title="Giải tán nhóm gia đình"
                              variant="outline"
                              onPress={handleDissolveFamily}
                              style={{ borderColor: colors.error }}
                              textStyle={{ color: colors.error }}
                            />
                            <Text style={styles.controlDesc}>
                              Toàn quyền Trưởng nhóm: Hủy và giải tán nhóm gia đình đối với tất cả thành viên.
                            </Text>
                          </View>
                        </View>
                      )
                    ) : (
                      // Thành viên thường hoặc Phó nhóm
                      <View style={{ width: '100%', gap: spacing.xs }}>
                        <Button
                          title="Rời khỏi gia đình này"
                          variant="outline"
                          onPress={handleLeaveFamily}
                        />
                        <View style={{ marginTop: spacing.xs }}>
                          <Button
                            title="Giải tán nhóm gia đình"
                            variant="outline"
                            onPress={handleDissolveFamily}
                            style={{ borderColor: colors.error }}
                            textStyle={{ color: colors.error }}
                          />
                        </View>
                      </View>
                    )}
                  </View>
                </View>
              )}

              {/* 2. TAB: MÃ QR NHÓM */}
              {tab === 'qr' && (
                <View style={styles.section}>
                  <View style={styles.qrTabCard}>
                    <View style={styles.familyBadge}>
                      <Text style={styles.familyBadgeText}><AppIcon name="home-outline" /> {currentFamilyName}</Text>
                    </View>

                    <Text style={styles.qrTabTitle}>Mã QR Tham Gia Nhóm</Text>
                    <Text style={styles.qrTabSub}>
                      Mở ứng dụng Family Health Assistant trên máy khác và quét mã QR này để vào nhóm gia đình.
                    </Text>

                    <View style={styles.qrWrapper}>
                      <Image
                        source={{ uri: getStandardQRCodeUrl(currentInviteCode, 240) }}
                        style={styles.qrImage}
                        resizeMode="contain"
                      />
                      <View style={[styles.cornerBox, styles.cornerTL]} />
                      <View style={[styles.cornerBox, styles.cornerTR]} />
                      <View style={[styles.cornerBox, styles.cornerBL]} />
                      <View style={[styles.cornerBox, styles.cornerBR]} />
                    </View>

                    <View style={styles.codeContainer}>
                      <View style={styles.codeTextBox}>
                        <Text style={styles.codeTextLabel}>MÃ MỜI GIA ĐÌNH</Text>
                        <Text style={styles.codeNumberText}>{currentInviteCode}</Text>
                      </View>
                      <TouchableOpacity
                        style={styles.copyBtn}
                        onPress={() => handleCopyInviteCode(currentInviteCode)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.copyBtnText}>Sao chép</Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.qrActionsRow}>
                      <Button
                        title="📤 Chia sẻ mã mời"
                        onPress={() => handleShareInviteCode(currentFamilyName, currentInviteCode)}
                        style={{ flex: 1 }}
                      />
                    </View>
                  </View>
                </View>
              )}

              {/* TAB: THAM GIA NHÓM (Chỉ hiển thị khi chưa có nhóm gia đình) */}
              {!hasFamily && tab === 'join' && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Tham gia nhóm gia đình</Text>
                  <Text style={styles.helperText}>
                    Quét mã QR từ màn hình người thân hoặc nhập mã mời để gửi yêu cầu gia nhập nhóm:
                  </Text>

                  {/* Quét mã QR lớn trực tiếp */}
                  <TouchableOpacity
                    style={styles.scanQrBigBtn}
                    onPress={() => setCameraScannerVisible(true)}
                    activeOpacity={0.8}
                  >
                    <View style={styles.scanQrBigIconCircle}>
                      <AppIcon color="#FFFFFF" name="camera-outline" style={styles.scanQrBigIcon} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.scanQrBigTitle}>Quét mã QR bằng Camera</Text>
                      <Text style={styles.scanQrBigSub}>
                        Tự động quét và gia nhập nhanh nhóm gia đình không cần nhập mã
                      </Text>
                    </View>
                    <Text style={{ fontSize: 18, color: colors.primary, fontWeight: '700' }}>→</Text>
                  </TouchableOpacity>

                  <View style={styles.orDividerRow}>
                    <View style={styles.orDividerLine} />
                    <Text style={styles.orDividerText}>HOẶC NHẬP MÃ THỦ CÔNG</Text>
                    <View style={styles.orDividerLine} />
                  </View>

                  <InputField
                    label="Mã mời gia đình *"
                    placeholder="Nhập mã mời 6 ký tự"
                    value={inviteCode}
                    onChangeText={(t) => setInviteCode(t.toUpperCase())}
                    autoCapitalize="characters"
                  />
                  <InputField
                    label="Tên hiển thị của bạn *"
                    placeholder="VD: Mẹ Mây / Bố Tuấn"
                    value={displayName}
                    onChangeText={setDisplayName}
                  />
                  <View style={{ marginBottom: 8 }}>
                    <Text style={{ fontSize: 13, fontWeight: '600', color: colors.textSecondary, marginBottom: 6 }}>
                      Chọn mối quan hệ với gia đình (không bắt buộc):
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {['Thành viên', 'Bố', 'Mẹ', 'Con', 'Vợ', 'Chồng', 'Ông', 'Bà', 'Cháu', 'Chắt'].map((rel) => (
                        <TouchableOpacity
                          key={rel}
                          onPress={() => setRelationship(relationship === rel ? '' : rel)}
                          style={{
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderRadius: 16,
                            backgroundColor: relationship === rel || (!relationship && rel === 'Thành viên') ? colors.primary : '#F3F4F6',
                            borderWidth: 1,
                            borderColor: relationship === rel || (!relationship && rel === 'Thành viên') ? colors.primary : '#E5E7EB',
                          }}
                        >
                          <Text style={{ fontSize: 13, fontWeight: relationship === rel || (!relationship && rel === 'Thành viên') ? '700' : '500', color: relationship === rel || (!relationship && rel === 'Thành viên') ? '#FFFFFF' : '#374151' }}>
                            {rel}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                  <InputField
                    label="Mối quan hệ với gia đình (không bắt buộc)"
                    placeholder="Mặc định: Thành viên"
                    value={relationship}
                    onChangeText={setRelationship}
                  />
                  <Button title="Gia nhập nhóm ngay" onPress={() => handleJoinFamily()} loading={loading} />

                  <View style={styles.createFamilyHintBox}>
                    <Text style={styles.createFamilyHintText}>Bạn muốn tạo nhóm gia đình? </Text>
                    <TouchableOpacity onPress={() => setTab('create')}>
                      <Text style={styles.createFamilyHintLink}>Tạo không gian gia đình mới</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* TAB: TẠO KHÔNG GIAN GIA ĐÌNH MỚI (Chỉ hiển thị khi chưa có nhóm) */}
              {!hasFamily && tab === 'create' && (
                <View style={styles.section}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm }}>
                    <Text style={styles.sectionTitle}>Tạo không gian gia đình mới</Text>
                  </View>
                  <Text style={styles.helperText}>Bạn sẽ là Trưởng nhóm nắm toàn quyền quản lý hệ thống gia đình này.</Text>
                  <InputField
                    label="Tên gia đình *"
                    placeholder="VD: Gia đình Nguyễn Văn"
                    value={familyName}
                    onChangeText={setFamilyName}
                  />
                  <InputField
                    label="Tên hiển thị của bạn *"
                    placeholder="VD: Ba Văn (Trưởng nhóm)"
                    value={displayName}
                    onChangeText={setDisplayName}
                  />

                  <InputField
                    label="Quan hệ trong gia đình"
                    placeholder="VD: Bố, Mẹ (để trống mặc định: Trưởng nhóm)"
                    value={relationship}
                    onChangeText={setRelationship}
                  />

                  <View style={{ marginTop: -8, marginBottom: 14 }}>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary, marginBottom: 6 }}>
                      Chọn nhanh quan hệ:
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {['Bố', 'Mẹ', 'Con', 'Vợ', 'Chồng', 'Ông', 'Bà', 'Cháu'].map((rel) => {
                        const isSelected = relationship === rel;
                        return (
                          <TouchableOpacity
                            key={rel}
                            onPress={() => setRelationship(isSelected ? '' : rel)}
                            style={{
                              paddingHorizontal: 12,
                              paddingVertical: 6,
                              borderRadius: 16,
                              backgroundColor: isSelected ? colors.primary : '#F3F4F6',
                              borderColor: isSelected ? colors.primary : '#E5E7EB',
                              borderWidth: 1,
                            }}
                          >
                            <Text
                              style={{
                                fontSize: 12,
                                fontWeight: isSelected ? '700' : '500',
                                color: isSelected ? '#FFFFFF' : '#374151',
                              }}
                            >
                              {rel}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                  <Button title="Tạo không gian ngay" onPress={handleCreateFamily} loading={loading} />

                  <View style={styles.createFamilyHintBox}>
                    <Text style={styles.createFamilyHintText}>Đã có mã mời từ người thân? </Text>
                    <TouchableOpacity onPress={() => setTab('join')}>
                      <Text style={styles.createFamilyHintLink}>Tham gia nhóm có sẵn</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {tab === 'dependent' && (
                <View style={styles.section}>
                  {/* Danh sách người phụ thuộc hiện có để cấp/tách tài khoản riêng ngay trong tab Người phụ thuộc */}
                  {currentFamilyMembers.some((m) => m.is_dependent && canOperateMember(m)) && (
                    <View
                      style={{
                        backgroundColor: '#EFF6FF',
                        borderColor: '#93C5FD',
                        borderWidth: 1,
                        borderRadius: borderRadius.md,
                        padding: spacing.sm + 4,
                        marginBottom: spacing.md,
                      }}
                    >
                      <Text style={{ fontSize: 14, fontWeight: '800', color: '#1E40AF', marginBottom: 4 }}>
                        <AppIcon name="rocket-launch-outline" /> Tạo tài khoản riêng cho người phụ thuộc hiện có
                      </Text>
                      <Text style={{ fontSize: 12, color: '#1E3A8A', marginBottom: 10, lineHeight: 17 }}>
                        Chọn thành viên phụ thuộc bên dưới để cấp tài khoản (Email/SĐT & mật khẩu) đăng nhập độc lập, giữ nguyên 100% lịch sử sức khỏe:
                      </Text>
                      <View style={{ gap: 8 }}>
                        {currentFamilyMembers
                          .filter((m) => m.is_dependent && canOperateMember(m))
                          .map((dep) => (
                            <View
                              key={dep.member_id}
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                backgroundColor: '#FFFFFF',
                                borderRadius: 10,
                                paddingHorizontal: 12,
                                paddingVertical: 8,
                                borderWidth: 1,
                                borderColor: '#BFDBFE',
                              }}
                            >
                              <View style={{ flex: 1, marginRight: 8 }}>
                                <Text style={{ fontSize: 14, fontWeight: '700', color: '#0F172A' }} numberOfLines={1}>
                                  {dep.display_name}
                                </Text>
                                <Text style={{ fontSize: 11, color: '#64748B' }}>
                                  Quan hệ: {dep.relationship || 'Người phụ thuộc'}
                                </Text>
                              </View>
                              <TouchableOpacity
                                style={{
                                  backgroundColor: colors.primary,
                                  paddingHorizontal: 12,
                                  paddingVertical: 7,
                                  borderRadius: 8,
                                }}
                                onPress={() => {
                                  setSeparateDependentTarget(dep);
                                  setSeparateFullName(dep.display_name || '');
                                  setSeparateAccount('');
                                  setSeparatePassword('');
                                  setSeparateConfirmPassword('');
                                  setSeparateError('');
                                }}
                              >
                                <Text style={{ fontSize: 12, fontWeight: '700', color: '#FFFFFF' }}>
                                  <AppIcon name="rocket-launch-outline" /> Tạo tài khoản
                                </Text>
                              </TouchableOpacity>
                            </View>
                          ))}
                      </View>
                    </View>
                  )}

                  <TouchableOpacity
                    style={styles.addDependentToggle}
                    activeOpacity={0.8}
                    onPress={() => setShowDependentForm((isVisible) => !isVisible)}
                  >
                    <Text style={styles.addDependentToggleText}>
                      {showDependentForm ? 'Đóng biểu mẫu' : 'Thêm hồ sơ thành viên phụ thuộc'}
                    </Text>
                  </TouchableOpacity>

                  {showDependentForm && (
                    <View>
                      <Text style={styles.sectionTitle}>Thêm hồ sơ Thành viên phụ thuộc mới</Text>
                      <View style={styles.infoBox}>
                        <Text style={styles.infoBoxTitle}><AppIcon name="information-outline" /> Quy định Thành viên phụ thuộc:</Text>
                        <Text style={styles.infoBoxText}>
                          • Thành viên phụ thuộc (Trẻ em, Người cao tuổi) không cần tài khoản đăng nhập riêng.{'\n'}
                          • Bạn có thể chọn 1 hoặc nhiều thành viên có tài khoản để cùng quản lý và theo dõi sức khỏe cho hồ sơ này.
                        </Text>
                      </View>

                      {renderMemberFormFields(
                        'Tên thành viên phụ thuộc *',
                        'VD: Bé Bông / Ông Nội',
                        'VD: Con trai, Mẹ ruột (để trống mặc định: Người phụ thuộc)'
                      )}

                      {/* CHỌN NGƯỜI QUẢN LÝ (CHỌN 1 HOẶC NHIỀU THÀNH VIÊN CÓ TÀI KHOẢN) */}
                      <View style={styles.managerSelectionSection}>
                        <View style={styles.managerSelectionHeader}>
                          <Text style={styles.managerSelectionTitle}>
                            Người quản lý & chăm sóc *
                          </Text>
                          <Text style={styles.managerSelectionCount}>
                            Đã chọn: {selectedManagerIds.length}
                          </Text>
                        </View>
                        <Text style={styles.managerSelectionSub}>
                          Chọn 1 hoặc nhiều thành viên có tài khoản để phân quyền quản lý sinh hiệu, lịch khám và nhắc nhở thuốc cho hồ sơ này:
                        </Text>

                        <View style={styles.managerListWrapper}>
                          {eligibleManagers.length === 0 ? (
                            <View style={styles.managerEmptyBox}>
                              <Text style={styles.managerEmptyText}>
                                Chưa tìm thấy thành viên có tài khoản. Bạn sẽ là người quản lý mặc định.
                              </Text>
                            </View>
                          ) : (
                            eligibleManagers.map((mgr) => {
                              const mgrId = mgr.user_id || mgr.member_id;
                              const isSelected = selectedManagerIds.includes(mgrId);
                              const isSelf = mgr.user_id === user?.id || mgr.member_id === selfMember?.member_id;
                              const roleTitle =
                                mgr.role === 'owner' ? 'Trưởng nhóm' : mgr.role === 'deputy' ? 'Phó nhóm' : 'Thành viên';
                              const roleBadgeColor =
                                mgr.role === 'owner' ? '#FEF3C7' : mgr.role === 'deputy' ? '#E0F2FE' : '#F1F5F9';
                              const roleTextColor =
                                mgr.role === 'owner' ? '#92400E' : mgr.role === 'deputy' ? '#075985' : '#475569';

                              return (
                                <TouchableOpacity
                                  key={mgr.member_id}
                                  style={[styles.managerItemCard, isSelected && styles.managerItemCardSelected]}
                                  activeOpacity={0.7}
                                  onPress={() => {
                                    if (isSelected) {
                                      if (selectedManagerIds.length === 1) {
                                        showAlert(
                                          'Lưu ý',
                                          'Cần có ít nhất 1 thành viên có tài khoản chịu trách nhiệm quản lý hồ sơ này.'
                                        );
                                        return;
                                      }
                                      setSelectedManagerIds(selectedManagerIds.filter((id) => id !== mgrId));
                                    } else {
                                      setSelectedManagerIds([...selectedManagerIds, mgrId]);
                                    }
                                  }}
                                >
                                  <View style={styles.managerItemLeft}>
                                    <View
                                      style={[
                                        styles.managerAvatarSmall,
                                        isSelected && styles.managerAvatarSmallSelected,
                                      ]}
                                    >
                                      <Text style={styles.managerAvatarSmallText}>
                                        {mgr.role === 'owner' ? <AppIcon name="crown-outline" /> : mgr.role === 'deputy' ? <AppIcon name="star-outline" /> : <AppIcon name="account-outline" />}
                                      </Text>
                                    </View>
                                    <View style={{ flex: 1 }}>
                                      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                                        <Text style={styles.managerItemName} numberOfLines={1}>
                                          {mgr.display_name} {isSelf ? '(Bạn)' : ''}
                                        </Text>
                                        <View style={[styles.managerRoleBadge, { backgroundColor: roleBadgeColor }]}>
                                          <Text style={[styles.managerRoleBadgeText, { color: roleTextColor }]}>
                                            {roleTitle}
                                          </Text>
                                        </View>
                                      </View>
                                      {mgr.relationship ? (
                                        <Text style={styles.managerItemSub}>Mối quan hệ: {mgr.relationship}</Text>
                                      ) : null}
                                    </View>
                                  </View>

                                  <View style={[styles.checkboxBox, isSelected && styles.checkboxBoxSelected]}>
                                    {isSelected && <AppIcon color="#FFFFFF" name="check" style={styles.checkboxTick} />}
                                  </View>
                                </TouchableOpacity>
                              );
                            })
                          )}
                        </View>
                      </View>

                      <Button title="Tạo hồ sơ phụ thuộc" onPress={handleCreateDependent} loading={loading} />
                    </View>
                  )}
                </View>
              )}

              {tab === 'edit' && (
                <View style={styles.section}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm }}>
                    <Text style={styles.sectionTitle}>Chỉnh sửa thông tin thành viên</Text>
                    <TouchableOpacity onPress={() => setTab('select')} style={{ padding: 4 }}>
                      <Text style={{ fontSize: 13, color: colors.primary, fontWeight: '700' }}>← Quay lại danh sách</Text>
                    </TouchableOpacity>
                  </View>

                  {renderMemberFormFields(
                    'Tên hiển thị *',
                    'VD: Bé Bông / Bố',
                    'VD: Bố, Mẹ, Con trai (để trống mặc định: Thành viên)'
                  )}

                  <View style={{ flexDirection: 'row', gap: 10, marginTop: spacing.sm }}>
                    <Button
                      title="Hủy"
                      variant="outline"
                      onPress={() => {
                        setTab('select');
                        setEditingMemberId(null);
                      }}
                      style={{ flex: 1 }}
                    />
                    <Button
                      title="Lưu thông tin"
                      onPress={handleUpdateMember}
                      loading={loading}
                      style={{ flex: 2 }}
                    />
                  </View>
                </View>
              )}
            </ScrollView>
          </View>
        </TouchableWithoutFeedback>
      </TouchableOpacity>

      {/* OVERLAY CÀI ĐẶT VAI TRÒ & PHÂN QUYỀN TRỰC TIẾP INLINE */}
      {selectedMemberForRole && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 30 }]}>
          <TouchableOpacity
            style={styles.roleModalOverlay}
            activeOpacity={1}
            onPress={() => setSelectedMemberForRole(null)}
          >
            <TouchableWithoutFeedback>
              <View style={styles.roleModalSheet}>
                <View style={styles.roleModalHeader}>
                  <Text style={styles.roleModalTitle}>Cài đặt vai trò & Phân quyền</Text>
                  <TouchableOpacity onPress={() => setSelectedMemberForRole(null)}>
                    <AppIcon name="close" style={styles.closeText} standalone />
                  </TouchableOpacity>
                </View>

                <View style={styles.roleModalMemberInfo}>
                  <Text style={styles.roleModalMemberName}>
                    {selectedMemberForRole.display_name}
                  </Text>
                  <Text style={styles.roleModalCurrentRole}>
                    Vai trò hiện tại: {selectedMemberForRole.role === 'owner' ? 'Trưởng nhóm' : selectedMemberForRole.role === 'deputy' ? 'Phó nhóm' : selectedMemberForRole.is_dependent ? 'Thành viên phụ thuộc' : 'Thành viên'}
                  </Text>
                  {selectedMemberForRole.is_dependent ? (
                    <Text style={styles.roleModalCaregiverText}>
                      <AppIcon name="shield-check-outline" /> Người chăm sóc chính:{' '}
                      <Text style={{ fontWeight: '800', color: '#92400E' }}>
                        {(() => {
                          const mgrIds: string[] = selectedMemberForRole.manager_ids || [];
                          const primaryMgr = selectedMemberForRole.managed_by;
                          const assignedManagers = currentFamilyMembers.filter((m) => {
                            if (m.is_dependent) return false;
                            return (
                              (m.user_id && mgrIds.includes(m.user_id)) ||
                              (m.member_id && mgrIds.includes(m.member_id)) ||
                              (m.user_id && m.user_id === primaryMgr) ||
                              (m.member_id && m.member_id === primaryMgr)
                            );
                          });
                          if (assignedManagers.length > 0) {
                            return assignedManagers.map((m) => m.display_name).join(', ');
                          }
                          return selectedMemberForRole.manager_name || 'Trưởng nhóm';
                        })()}
                      </Text>
                    </Text>
                  ) : null}
                </View>

                <View style={styles.roleOptionsList}>
                  {/* Thành viên phụ thuộc KHÔNG thể được chuyển chức năng Trưởng nhóm hay Phó nhóm */}
                  {selectedMemberForRole.is_dependent && (
                    <View style={styles.dependentNoticeBox}>
                      <Text style={styles.dependentNoticeText}>
                        <AppIcon name="shield-check-outline" /> Thành viên phụ thuộc không thể chuyển chức vụ Trưởng nhóm hay Phó nhóm.
                      </Text>
                    </View>
                  )}

                  {/* Chỉ Trưởng nhóm mới có thể phân quyền cấp bậc và chỉ áp dụng cho thành viên độc lập (không áp dụng cho người phụ thuộc) */}
                  {effectiveUserRole === 'owner' && selectedMemberForRole.role !== 'owner' && !selectedMemberForRole.is_dependent && (
                    <>
                      <TouchableOpacity
                        style={styles.roleActionBtn}
                        onPress={() => {
                          const targetId = selectedMemberForRole.member_id || selectedMemberForRole.id;
                          const newRole = selectedMemberForRole.role === 'deputy' ? 'member' : 'deputy';
                          setSelectedMemberForRole(null);
                          handleAssignRole(targetId, newRole);
                        }}
                      >
                        <Text style={styles.roleActionBtnIcon}>
                          {selectedMemberForRole.role === 'deputy' ? <AppIcon name="account-outline" /> : <AppIcon name="star-outline" />}
                        </Text>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.roleActionBtnTitle}>
                            {selectedMemberForRole.role === 'deputy'
                              ? 'Chuyển về Thành viên thường'
                              : 'Chỉ định làm Phó nhóm'}
                          </Text>
                          <Text style={styles.roleActionBtnDesc}>
                            {selectedMemberForRole.role === 'deputy'
                              ? 'Thu hồi quyền quản lý và phân quyền thành viên'
                              : 'Được quyền quản lý thành viên và xem hồ sơ y tế'}
                          </Text>
                        </View>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.roleActionBtn}
                        onPress={() => {
                          const targetId = selectedMemberForRole.member_id || selectedMemberForRole.id;
                          const targetName = selectedMemberForRole.display_name;
                          setSelectedMemberForRole(null);
                          handleTransferOwner(targetId, targetName);
                        }}
                      >
                        <AppIcon name="crown-outline" style={styles.roleActionBtnIcon} standalone />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.roleActionBtnTitle}>Chuyển giao quyền Trưởng nhóm</Text>
                          <Text style={styles.roleActionBtnDesc}>
                            Trao toàn quyền quản lý tối cao nhóm gia đình
                          </Text>
                        </View>
                      </TouchableOpacity>
                    </>
                  )}

                  {/* Đổi người chăm sóc chính cho thành viên phụ thuộc (Chỉ Trưởng nhóm, Phó nhóm hoặc người quản lý được phân công) */}
                  {selectedMemberForRole.is_dependent &&
                    (effectiveUserRole === 'owner' ||
                      effectiveUserRole === 'deputy' ||
                      selectedMemberForRole.managed_by === user?.id ||
                      selectedMemberForRole.managed_by === selfMember?.member_id ||
                      (selectedMemberForRole.manager_ids || []).includes(user?.id) ||
                      (selectedMemberForRole.manager_ids || []).includes(selfMember?.member_id)) && (
                    <TouchableOpacity
                      style={styles.roleActionBtn}
                      onPress={() => {
                        const target = selectedMemberForRole;
                        setSelectedMemberForRole(null);
                        setTransferDependentTarget(target);
                      }}
                    >
                      <AppIcon name="handshake-outline" style={styles.roleActionBtnIcon} standalone />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.roleActionBtnTitle}>Đổi người chăm sóc chính</Text>
                        <Text style={styles.roleActionBtnDesc}>
                          Chuyển quyền quản lý và chăm sóc cho 1 thành viên độc lập khác
                        </Text>
                      </View>
                    </TouchableOpacity>
                  )}

                  {/* Tách tài khoản phụ thuộc thành tài khoản riêng độc lập (Trưởng nhóm, Phó nhóm hoặc Người chăm sóc) */}
                  {selectedMemberForRole.is_dependent &&
                    (effectiveUserRole === 'owner' ||
                      effectiveUserRole === 'deputy' ||
                      selectedMemberForRole.managed_by === user?.id ||
                      selectedMemberForRole.managed_by === selfMember?.member_id ||
                      (selectedMemberForRole.manager_ids || []).includes(user?.id) ||
                      (selectedMemberForRole.manager_ids || []).includes(selfMember?.member_id)) && (
                    <TouchableOpacity
                      style={styles.roleActionBtn}
                      onPress={() => {
                        const target = selectedMemberForRole;
                        setSelectedMemberForRole(null);
                        setSeparateDependentTarget(target);
                        setSeparateFullName(target.display_name || '');
                        setSeparateAccount('');
                        setSeparatePassword('');
                        setSeparateConfirmPassword('');
                        setSeparateError('');
                      }}
                    >
                      <AppIcon name="rocket-launch-outline" style={styles.roleActionBtnIcon} standalone />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.roleActionBtnTitle}>Tách thành tài khoản riêng</Text>
                        <Text style={styles.roleActionBtnDesc}>
                          Cung cấp tên đăng nhập & mật khẩu độc lập (bảo lưu 100% dữ liệu sức khỏe)
                        </Text>
                      </View>
                    </TouchableOpacity>
                  )}

                  {/* Sửa thông tin hiển thị (Chỉ Trưởng nhóm, Phó nhóm, chính bản thân hoặc người quản lý người phụ thuộc) */}
                  {canOperateMember(selectedMemberForRole) && (
                    <TouchableOpacity
                      style={styles.roleActionBtn}
                      onPress={() => {
                        const target = selectedMemberForRole;
                        setSelectedMemberForRole(null);
                        startEditMember(target);
                      }}
                    >
                      <AppIcon name="pencil-outline" style={styles.roleActionBtnIcon} standalone />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.roleActionBtnTitle}>Chỉnh sửa tên & mối quan hệ</Text>
                        <Text style={styles.roleActionBtnDesc}>
                          Cập nhật danh xưng và quan hệ gia đình
                        </Text>
                      </View>
                    </TouchableOpacity>
                  )}

                  {/* Xóa thành viên */}
                  {((selectedMemberForRole.is_dependent && effectiveUserRole === 'owner') ||
                    (!selectedMemberForRole.is_dependent && (
                      (effectiveUserRole === 'owner' && selectedMemberForRole.role !== 'owner') ||
                      (effectiveUserRole === 'deputy' && selectedMemberForRole.role === 'member')
                    ))) && (
                    <TouchableOpacity
                      style={[styles.roleActionBtn, styles.roleActionBtnDanger]}
                      onPress={() => {
                        const targetId = selectedMemberForRole.member_id || selectedMemberForRole.id;
                        const targetName = selectedMemberForRole.display_name;
                        const targetFamId = selectedMemberForRole.family_id || activeMember?.familyId;
                        setSelectedMemberForRole(null);
                        handleRemoveMember(targetId, targetName, targetFamId);
                      }}
                    >
                      <AppIcon name="trash-can-outline" style={styles.roleActionBtnIcon} standalone />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.roleActionBtnTitle, { color: colors.error }]}>
                          {selectedMemberForRole.is_dependent ? 'Xóa tài khoản phụ thuộc' : 'Xóa khỏi không gian gia đình'}
                        </Text>
                        <Text style={styles.roleActionBtnDesc}>
                          {selectedMemberForRole.is_dependent
                            ? 'Chỉ Trưởng nhóm có quyền xóa hồ sơ phụ thuộc này'
                            : 'Loại bỏ tài khoản này ra khỏi nhóm gia đình'}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  )}
                </View>

                <Button
                  title="Đóng"
                  variant="outline"
                  onPress={() => setSelectedMemberForRole(null)}
                  style={{ marginTop: spacing.md }}
                />
              </View>
            </TouchableWithoutFeedback>
          </TouchableOpacity>
        </View>
      )}

      {/* OVERLAY CHỌN NGƯỜI CHĂM SÓC CHÍNH MỚI */}
      {transferDependentTarget && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 30 }]}>
          <TouchableOpacity
            style={styles.roleModalOverlay}
            activeOpacity={1}
            onPress={() => setTransferDependentTarget(null)}
          >
            <TouchableWithoutFeedback>
              <View style={styles.roleModalSheet}>
                <View style={styles.roleModalHeader}>
                  <Text style={styles.roleModalTitle}>Chọn người chăm sóc chính mới</Text>
                  <TouchableOpacity onPress={() => setTransferDependentTarget(null)}>
                    <AppIcon name="close" style={styles.closeText} standalone />
                  </TouchableOpacity>
                </View>

                <Text style={{ ...typography.caption, color: colors.textSecondary, marginBottom: spacing.sm }}>
                  Đang chuyển quyền chăm sóc cho thành viên: <Text style={{ fontWeight: '700', color: colors.textPrimary }}>{transferDependentTarget.display_name}</Text>
                </Text>

                <ScrollView style={{ maxHeight: 300, marginBottom: spacing.md }}>
                  {currentFamilyMembers
                    .filter((m) => !m.is_dependent)
                    .map((m) => {
                      const isCurrentManager = m.user_id === transferDependentTarget.managed_by || m.member_id === transferDependentTarget.managed_by;
                      return (
                        <TouchableOpacity
                          key={m.member_id}
                          style={[
                            styles.roleActionBtn,
                            { marginBottom: spacing.xs },
                            isCurrentManager && { borderColor: colors.primary, backgroundColor: colors.primaryLight + '20' }
                          ]}
                          disabled={isCurrentManager}
                          onPress={() => {
                            showAlert(
                              'Xác nhận chuyển quyền',
                              `Bạn có chắc chắn muốn chuyển quyền chăm sóc "${transferDependentTarget.display_name}" cho ${m.display_name}?`,
                              [
                                { text: 'Hủy', style: 'cancel' },
                                {
                                  text: 'Chuyển giao',
                                  onPress: () => handleTransferDependentManager(m),
                                }
                              ]
                            );
                          }}
                        >
                          <Text style={styles.roleActionBtnIcon}>{m.role === 'owner' ? <AppIcon name="crown-outline" /> : m.role === 'deputy' ? <AppIcon name="star-outline" /> : <AppIcon name="account-outline" />}</Text>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.roleActionBtnTitle}>
                              {m.display_name} {isCurrentManager ? '(Đang chăm sóc)' : ''}
                            </Text>
                            <Text style={styles.roleActionBtnDesc}>
                              {m.role === 'owner' ? 'Trưởng nhóm' : m.role === 'deputy' ? 'Phó nhóm' : 'Thành viên'} • {m.relationship || 'Thành viên'}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                </ScrollView>

                <Button
                  title="Hủy"
                  variant="outline"
                  onPress={() => setTransferDependentTarget(null)}
                />
              </View>
            </TouchableWithoutFeedback>
          </TouchableOpacity>
        </View>
      )}

      {/* OVERLAY TÁCH THÀNH VIÊN PHỤ THUỘC THÀNH TÀI KHOẢN ĐỘC LẬP */}
      {separateDependentTarget && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 30 }]}>
          <TouchableOpacity
            style={styles.roleModalOverlay}
            activeOpacity={1}
            onPress={() => {
              if (!isSeparatingDependent) setSeparateDependentTarget(null);
            }}
          >
            <TouchableWithoutFeedback>
              <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                style={[styles.roleModalSheet, { maxHeight: '90%' }]}
              >
                <View style={styles.roleModalHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                    <AppIcon name="rocket-launch-outline" style={{ fontSize: 20 }} standalone />
                    <Text style={styles.roleModalTitle}>Tách thành tài khoản riêng</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      if (!isSeparatingDependent) setSeparateDependentTarget(null);
                    }}
                    disabled={isSeparatingDependent}
                  >
                    <AppIcon name="close" style={styles.closeText} standalone />
                  </TouchableOpacity>
                </View>

                <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                  <View
                    style={{
                      backgroundColor: '#EFF6FF',
                      borderColor: '#93C5FD',
                      borderWidth: 1,
                      borderRadius: borderRadius.md,
                      padding: spacing.sm + 2,
                      marginBottom: spacing.md,
                    }}
                  >
                    <Text style={{ ...typography.bodySmall, color: '#1E40AF', fontWeight: '700', marginBottom: 2 }}>
                      <AppIcon name="lightbulb-on-outline" /> Tách tài khoản độc lập cho {separateDependentTarget.display_name}
                    </Text>
                    <Text style={{ ...typography.caption, color: '#1E3A8A', lineHeight: 18 }}>
                      Sau khi tách, thành viên có thể tự đăng nhập bằng Email/SĐT và mật khẩu riêng. Toàn bộ lịch sử sức khỏe, chỉ số sinh hiệu, tiêm chủng và lịch nhắc nhở được bảo lưu trọn vẹn 100%!
                    </Text>
                  </View>

                  <InputField
                    label="Tên hiển thị tài khoản (*)"
                    placeholder="Họ và tên thành viên"
                    value={separateFullName}
                    onChangeText={setSeparateFullName}
                    autoCapitalize="words"
                  />

                  <InputField
                    label="Tên đăng nhập (Email / SĐT / Username) (*)"
                    placeholder="VD: nguyenvanan@gmail.com hoặc 0912345678"
                    value={separateAccount}
                    onChangeText={(val) => {
                      setSeparateAccount(val);
                      if (separateError) setSeparateError('');
                    }}
                    autoCapitalize="none"
                    keyboardType="email-address"
                  />

                  <InputField
                    label="Mật khẩu đăng nhập (*)"
                    placeholder="Tối thiểu 6 ký tự"
                    value={separatePassword}
                    onChangeText={(val) => {
                      setSeparatePassword(val);
                      if (separateError) setSeparateError('');
                    }}
                    secureTextEntry
                  />

                  <InputField
                    label="Xác nhận mật khẩu (*)"
                    placeholder="Nhập lại mật khẩu ở trên"
                    value={separateConfirmPassword}
                    onChangeText={(val) => {
                      setSeparateConfirmPassword(val);
                      if (separateError) setSeparateError('');
                    }}
                    secureTextEntry
                  />

                  {Boolean(separateError) && (
                    <View
                      style={{
                        backgroundColor: '#FEF2F2',
                        borderColor: '#F87171',
                        borderWidth: 1,
                        borderRadius: borderRadius.sm,
                        padding: spacing.xs + 4,
                        marginBottom: spacing.sm,
                      }}
                    >
                      <Text style={{ ...typography.caption, color: '#DC2626', fontWeight: '600' }}>
                        <AppIcon name="alert-outline" color="#D97706" /> {separateError}
                      </Text>
                    </View>
                  )}

                  <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, marginBottom: spacing.xs }}>
                    <Button
                      title="Hủy"
                      variant="outline"
                      style={{ flex: 1 }}
                      onPress={() => setSeparateDependentTarget(null)}
                      disabled={isSeparatingDependent}
                    />
                    <Button
                      title={isSeparatingDependent ? 'Đang tạo...' : 'Tạo tài khoản'}
                      style={{ flex: 2 }}
                      onPress={handleSeparateDependent}
                      disabled={isSeparatingDependent}
                    />
                  </View>
                </ScrollView>
              </KeyboardAvoidingView>
            </TouchableWithoutFeedback>
          </TouchableOpacity>
        </View>
      )}

      {/* OVERLAY CHỌN NGƯỜI KẾ NHIỆM TRƯỞNG NHÓM TRƯỚC KHI RỜI NHÓM */}
      {showTransferSuccessorModal && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 30 }]}>
          <TouchableOpacity
            style={styles.roleModalOverlay}
            activeOpacity={1}
            onPress={() => setShowTransferSuccessorModal(false)}
          >
            <TouchableWithoutFeedback>
              <View style={styles.roleModalSheet}>
                <View style={styles.roleModalHeader}>
                  <Text style={styles.roleModalTitle}>Chọn Trưởng nhóm mới để rời nhóm</Text>
                  <TouchableOpacity onPress={() => setShowTransferSuccessorModal(false)}>
                    <AppIcon name="close" style={styles.closeText} standalone />
                  </TouchableOpacity>
                </View>

                <Text style={{ ...typography.caption, color: colors.textSecondary, marginBottom: spacing.md }}>
                  Bạn có thể để hệ thống tự động phân quyền theo thứ tự ưu tiên hoặc chỉ định đích danh thành viên:
                </Text>

                {/* TÙY CHỌN 1: TỰ ĐỘNG PHÂN QUYỀN THEO THỨ TỰ ƯU TIÊN */}
                <TouchableOpacity
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: '#EFF6FF',
                    borderColor: colors.primary,
                    borderWidth: 1.5,
                    borderRadius: borderRadius.md,
                    padding: spacing.sm + 2,
                    marginBottom: spacing.sm,
                  }}
                  onPress={() => {
                    showAlert(
                      'Tự động phân quyền & Rời nhóm',
                      'Hệ thống sẽ tự động chuyển quyền Trưởng nhóm theo thứ tự ưu tiên:\n1. Phó nhóm (nếu có)\n2. Thành viên tham gia sớm nhất\n\nToàn bộ dữ liệu cá nhân của bạn vẫn được bảo toàn nguyên vẹn.',
                      [
                        { text: 'Hủy', style: 'cancel' },
                        {
                          text: 'Đồng ý & Rời nhóm',
                          style: 'destructive',
                          onPress: async () => {
                            const familyIdToLeave =
                              activeMember?.familyId ||
                              families.find((f) => Boolean(f.family_id))?.family_id;
                            if (!familyIdToLeave) return;
                            setLoading(true);
                            try {
                              const res = await familyService.leaveFamily(familyIdToLeave);
                              showAlert('Thành công', res.message || 'Hệ thống đã tự động chuyển quyền Trưởng nhóm và bạn đã rời nhóm thành công.');
                              setShowTransferSuccessorModal(false);
                              setActiveMember(null);
                              await refreshFamilies();
                              onClose();
                            } catch (e: any) {
                              showAlert('Lỗi', e?.response?.data?.message || 'Không thể rời nhóm.');
                            } finally {
                              setLoading(false);
                            }
                          },
                        },
                      ]
                    );
                  }}
                >
                  <AppIcon name="lightning-bolt-outline" style={{ fontSize: 22, marginRight: spacing.sm }} standalone />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: colors.primary }}>
                      Tự động phân quyền & Rời nhóm
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
                      Hệ thống tự động chọn: Phó nhóm ➔ Thành viên
                    </Text>
                  </View>
                  <Text style={{ fontSize: 16, color: colors.primary, fontWeight: '700' }}>→</Text>
                </TouchableOpacity>

                <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: spacing.xs }}>
                  <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
                  <Text style={{ fontSize: 11, color: colors.textSecondary, marginHorizontal: 8 }}>
                    HOẶC CHỈ ĐỊNH ĐÍCH DANH THÀNH VIÊN
                  </Text>
                  <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
                </View>

                <ScrollView style={{ maxHeight: 260, marginBottom: spacing.md, marginTop: spacing.xs }}>
                  {eligibleSuccessors
                    .sort((a, b) => (a.role === 'deputy' ? -1 : b.role === 'deputy' ? 1 : 0))
                    .map((m) => (
                      <TouchableOpacity
                        key={m.member_id}
                        style={[styles.roleActionBtn, { marginBottom: spacing.xs }]}
                        onPress={() => {
                          showAlert(
                            'Xác nhận chuyển giao & Rời nhóm',
                            `Chuyển quyền Trưởng nhóm cho "${m.display_name}" và rời khỏi nhóm ngay lập tức?`,
                            [
                              { text: 'Hủy', style: 'cancel' },
                              {
                                text: 'Đồng ý & Rời nhóm',
                                style: 'destructive',
                                onPress: () => executeTransferAndLeave(m),
                              },
                            ]
                          );
                        }}
                      >
                        <Text style={styles.roleActionBtnIcon}>
                          {m.role === 'deputy' ? <AppIcon name="star-outline" /> : <AppIcon name="account-outline" />}
                        </Text>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.roleActionBtnTitle}>
                            {m.display_name} {m.role === 'deputy' ? '(Phó nhóm)' : ''}
                          </Text>
                          <Text style={styles.roleActionBtnDesc}>
                            {m.role === 'deputy' ? 'Phó nhóm' : 'Thành viên'} • {m.relationship || 'Thành viên'}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 16, color: colors.primary, fontWeight: '700' }}>→</Text>
                      </TouchableOpacity>
                    ))}
                </ScrollView>

                <Button
                  title="Hủy"
                  variant="outline"
                  onPress={() => setShowTransferSuccessorModal(false)}
                />
              </View>
            </TouchableWithoutFeedback>
          </TouchableOpacity>
        </View>
      )}

      {/* Overlay Nhập Mã Nhóm Tham Gia */}
      {showJoinCodeModal && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 30 }]}>
          <TouchableOpacity
            style={styles.roleModalOverlay}
            activeOpacity={1}
            onPress={() => {
              setShowJoinCodeModal(false);
              setJoinCodeInput('');
            }}
          >
            <TouchableWithoutFeedback>
              <View style={styles.joinDialogContainer}>
                <Text style={styles.joinDialogTitle}><AppIcon name="pencil-outline" /> Nhập Mã Nhóm Gia Đình</Text>
                <Text style={styles.joinDialogDesc}>
                  Nhập mã nhóm (6 ký tự) được Trưởng nhóm hoặc Phó nhóm cung cấp để gửi yêu cầu gia nhập:
                </Text>
                <InputField
                  label="Mã mời gia đình (*)"
                  placeholder="Nhập mã mời 6 ký tự"
                  value={joinCodeInput}
                  onChangeText={(t) => setJoinCodeInput(t.toUpperCase())}
                  autoCapitalize="characters"
                />
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                  <Button
                    title="Hủy"
                    variant="outline"
                    style={{ flex: 1 }}
                    onPress={() => {
                      setShowJoinCodeModal(false);
                      setJoinCodeInput('');
                    }}
                  />
                  <Button
                    title="Gia nhập"
                    style={{ flex: 1 }}
                    loading={loading}
                    onPress={async () => {
                      if (!joinCodeInput.trim()) {
                        showAlert('Lỗi', 'Vui lòng nhập mã mời gia đình.');
                        return;
                      }
                      await handleJoinFamily(joinCodeInput.trim());
                      setShowJoinCodeModal(false);
                      setJoinCodeInput('');
                    }}
                  />
                </View>
              </View>
            </TouchableWithoutFeedback>
          </TouchableOpacity>
        </View>
      )}

      <QRCodeModal
        visible={qrModalVisible}
        onClose={() => setQrModalVisible(false)}
        inviteCode={families.find((f) => f.family_id === activeMember?.familyId)?.invite_code || ''}
        familyName={activeMember?.familyName}
        onOpenScanner={() => setCameraScannerVisible(true)}
      />

      <CameraScannerModal
        visible={cameraScannerVisible}
        onClose={() => setCameraScannerVisible(false)}
        onCodeScanned={async (code) => {
          setCameraScannerVisible(false);
          const nameToUse = displayName.trim() || user?.fullName || user?.full_name || 'Thành viên';
          setDisplayName(nameToUse);
          await handleJoinFamily(code);
        }}
      />

      {/* OVERLAY CHỌN NGÀY SINH BẰNG CALENDAR MATRIX */}
      {showDobPickerModal && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 30 }]}>
          <TouchableOpacity
            style={styles.calendarModalOverlay}
            activeOpacity={1}
            onPress={() => setShowDobPickerModal(false)}
          >
            <TouchableWithoutFeedback>
              <View style={styles.calendarModalCard}>
                <View style={styles.calendarModalHeader}>
                  <View>
                    <Text style={styles.calendarModalTitle}><AppIcon name="calendar-month-outline" /> Chọn ngày sinh</Text>
                    <Text style={styles.calendarModalSub}>Chạm để chọn ngày hoặc chuyển tháng/năm</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setShowDobPickerModal(false)}
                    style={styles.calendarCloseBtn}
                  >
                    <AppIcon name="close" style={styles.calendarCloseText} standalone />
                  </TouchableOpacity>
                </View>

                <CalendarPicker
                  value={memberDob || new Date().toISOString().split('T')[0]}
                  locale="vi"
                  maxDate={new Date().toISOString().split('T')[0]}
                  onDateChange={(selectedDateStr) => {
                    setMemberDob(selectedDateStr);
                    setShowDobPickerModal(false);
                  }}
                />
              </View>
            </TouchableWithoutFeedback>
          </TouchableOpacity>
        </View>
      )}
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    maxHeight: '92%',
    padding: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  headerTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  closeBtn: {
    padding: spacing.xs,
  },
  closeText: {
    fontSize: 20,
    color: colors.textSecondary,
  },
  tabBarWrapper: {
    backgroundColor: colors.surfaceSecondary,
    borderRadius: borderRadius.md,
    padding: 3,
    marginBottom: spacing.md,
  },
  tabScrollContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tabBtn: {
    paddingVertical: spacing.xs + 3,
    paddingHorizontal: 12,
    alignItems: 'center',
    borderRadius: borderRadius.sm,
  },
  tabBtnActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  tabText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  tabTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  // QR Tab & Join Tab Styles
  qrTabCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  familyBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: spacing.xs,
  },
  familyBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#15803D',
  },
  qrTabTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    marginTop: 4,
    marginBottom: 2,
  },
  qrTabSub: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  qrWrapper: {
    width: 200,
    height: 200,
    backgroundColor: '#FFFFFF',
    padding: 10,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  qrImage: {
    width: 180,
    height: 180,
  },
  cornerBox: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderColor: colors.primary,
  },
  cornerTL: {
    top: 4,
    left: 4,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: 4,
  },
  cornerTR: {
    top: 4,
    right: 4,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: 4,
  },
  cornerBL: {
    bottom: 4,
    left: 4,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: 4,
  },
  cornerBR: {
    bottom: 4,
    right: 4,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: 4,
  },
  codeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    width: '100%',
    marginBottom: spacing.md,
  },
  codeTextBox: {
    flex: 1,
  },
  codeTextLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
  },
  codeNumberText: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: 2,
  },
  copyBtn: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: borderRadius.sm,
  },
  copyBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  qrActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    width: '100%',
  },
  scanQrBigBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight + '25',
    borderWidth: 1.5,
    borderColor: colors.primary + '50',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: 12,
  },
  scanQrBigIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanQrBigIcon: {
    fontSize: 22,
  },
  scanQrBigTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  scanQrBigSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  orDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: spacing.sm,
    gap: 8,
  },
  orDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  orDividerText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
    letterSpacing: 1,
  },
  createFamilyHintBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.md,
    flexWrap: 'wrap',
  },
  createFamilyHintText: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  createFamilyHintLink: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  content: {
    maxHeight: 460,
  },
  section: {
    marginBottom: spacing.lg,
  },
  listHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  addDependentToggle: {
    alignItems: 'center',
    backgroundColor: colors.primaryLight + '30',
    borderColor: colors.primary,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    marginBottom: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  addDependentToggleText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  helperText: {
    ...typography.caption,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
  },
  emptyBox: {
    padding: spacing.md,
    alignItems: 'center',
  },
  emptyText: {
    ...typography.bodyRegular,
    color: colors.textSecondary,
  },
  mtSm: {
    marginTop: spacing.sm,
  },
  memberCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
  },
  memberCardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight + '30',
  },
  // Nổi bật cho Thành viên phụ thuộc
  memberCardDependent: {
    backgroundColor: '#FFFBEB',
    borderColor: '#F59E0B',
    borderWidth: 1.8,
  },
  memberCardDependentSelected: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D97706',
    borderWidth: 2,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  avatarOwner: {
    backgroundColor: '#f59e0b',
  },
  avatarDeputy: {
    backgroundColor: '#0284c7',
  },
  avatarDependent: {
    backgroundColor: '#F59E0B',
    borderWidth: 2,
    borderColor: '#D97706',
  },
  avatarText: {
    color: colors.textInverted,
    fontWeight: '700',
    fontSize: 16,
  },
  memberMeta: {
    flex: 1,
  },
  memberNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  memberTitle: {
    ...typography.bodyBold,
    color: colors.textPrimary,
    fontSize: 14,
    flexShrink: 1,
  },
  memberTitleDependent: {
    color: '#92400E',
    fontWeight: '800',
  },
  caregiverInfoText: {
    fontSize: 11,
    color: '#B45309',
    marginTop: 2,
  },
  memberSub: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  codeText: {
    ...typography.caption,
    color: colors.primary,
    fontSize: 11,
    marginTop: 1,
  },
  checkIcon: {
    color: colors.primary,
    fontSize: 18,
    fontWeight: '700',
    marginLeft: spacing.xs,
  },
  settingsRoleBtn: {
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: spacing.xs,
  },
  settingsRoleBtnText: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textSecondary,
    marginTop: -3,
  },
  badgeOwner: {
    backgroundColor: '#fef3c7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    flexShrink: 0,
  },
  badgeOwnerText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#b45309',
  },
  badgeDeputy: {
    backgroundColor: '#e0f2fe',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    flexShrink: 0,
  },
  badgeDeputyText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0369a1',
  },
  badgeDependentHighlight: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    flexShrink: 0,
  },
  badgeDependentHighlightText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#B45309',
  },
  badgeIndependent: {
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    flexShrink: 0,
  },
  badgeIndependentText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#475569',
  },
  dependentNoticeBox: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    marginBottom: spacing.xs,
  },
  dependentNoticeText: {
    ...typography.caption,
    color: '#92400E',
    fontWeight: '700',
    fontSize: 12,
  },
  infoBox: {
    backgroundColor: '#f0f9ff',
    borderColor: '#bae6fd',
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  infoBoxTitle: {
    ...typography.bodyBold,
    color: '#0369a1',
    marginBottom: 4,
  },
  infoBoxText: {
    ...typography.caption,
    color: '#334155',
    lineHeight: 18,
  },
  roleActionBox: {
    backgroundColor: colors.background,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: spacing.md,
  },
  ownerControls: {
    marginBottom: spacing.xs,
  },
  controlTitle: {
    ...typography.caption,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
    fontWeight: '700',
  },
  controlDesc: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 4,
    textAlign: 'center',
  },
  // Role Setting Modal
  roleModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
  },
  roleModalSheet: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    width: '100%',
    maxWidth: 400,
  },
  roleModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  roleModalTitle: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  roleModalMemberInfo: {
    backgroundColor: colors.surfaceSecondary,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  roleModalMemberName: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  roleModalCurrentRole: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  roleModalCaregiverText: {
    ...typography.caption,
    color: '#B45309',
    fontWeight: '700',
    marginTop: 4,
  },
  roleOptionsList: {
    gap: spacing.xs,
  },
  roleActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.sm + 2,
    borderRadius: borderRadius.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  roleActionBtnDanger: {
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
  },
  roleActionBtnIcon: {
    fontSize: 20,
  },
  roleActionBtnTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  roleActionBtnDesc: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 1,
  },
  tabRowTwo: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSecondary,
    borderRadius: borderRadius.md,
    padding: 3,
    marginBottom: spacing.md,
    gap: 4,
  },
  tabBtnTwo: {
    flex: 1,
    paddingVertical: spacing.xs + 3,
    alignItems: 'center',
    borderRadius: borderRadius.sm,
  },
  tabTextTwo: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  tabRowThree: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tabBtnThree: {
    flex: 1,
    paddingVertical: spacing.xs + 3,
    paddingHorizontal: 4,
    alignItems: 'center',
    borderRadius: borderRadius.sm,
  },
  tabTextThree: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  unjoinedBanner: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#FDE68A',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  unjoinedIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unjoinedIconText: {
    fontSize: 20,
  },
  unjoinedBannerTitle: {
    ...typography.h3,
    color: '#92400E',
    fontSize: 15,
  },
  unjoinedBannerSub: {
    ...typography.caption,
    color: '#B45309',
    marginTop: 2,
    fontSize: 12,
    lineHeight: 16,
  },
  groupBanner: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1.5,
    borderColor: '#86EFAC',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  groupBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  groupIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupIconText: {
    fontSize: 20,
  },
  groupBannerLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#166534',
    textTransform: 'uppercase',
  },
  groupBannerTitle: {
    ...typography.h3,
    color: '#14532D',
    marginTop: 1,
  },
  groupCodeBadge: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: borderRadius.md,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignItems: 'center',
  },
  groupCodeLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#166534',
  },
  groupCodeValue: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: 1,
  },
  joinDialogContainer: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    width: '100%',
    maxWidth: 380,
  },
  joinDialogTitle: {
    ...typography.h3,
    color: colors.textPrimary,
    marginBottom: 6,
  },
  joinDialogDesc: {
    ...typography.bodyRegular,
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: spacing.md,
  },
  memberSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  ageBadge: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  ageBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4338CA',
  },
  addDobPill: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  addDobPillText: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  dobFieldContainer: {
    marginBottom: spacing.md,
  },
  dobFieldHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  dobFieldLabel: {
    fontSize: 13,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  dobClearText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.error || '#EF4444',
  },
  dobSelectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  dobSelectorLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  dobSelectorText: {
    fontSize: 14,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  dobSelectorPlaceholder: {
    color: '#94A3B8',
    fontWeight: '400',
  },
  calendarModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
  },
  calendarModalCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    width: '100%',
    maxWidth: 360,
    padding: spacing.md,
    ...shadows.medium,
  },
  calendarModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    paddingBottom: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  calendarModalTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  calendarModalSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  calendarCloseBtn: {
    padding: spacing.xs,
  },
  calendarCloseText: {
    fontSize: 18,
    color: colors.textMuted,
    fontWeight: 'bold',
  },
  viewOnlyBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  viewOnlyBadgeText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  managerSelectionSection: {
    marginVertical: spacing.md,
    backgroundColor: '#F8FAFC',
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: spacing.md,
  },
  managerSelectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  managerSelectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  managerSelectionCount: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  managerSelectionSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
    lineHeight: 17,
  },
  managerListWrapper: {
    gap: 8,
  },
  managerEmptyBox: {
    padding: spacing.md,
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.sm,
    alignItems: 'center',
  },
  managerEmptyText: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
  },
  managerItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: borderRadius.md,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    padding: 10,
  },
  managerItemCardSelected: {
    borderColor: colors.primary,
    backgroundColor: '#F0FDFA',
  },
  managerItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
    gap: 10,
  },
  managerAvatarSmall: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  managerAvatarSmallSelected: {
    backgroundColor: '#CCFBF1',
    borderColor: colors.primary,
  },
  managerAvatarSmallText: {
    fontSize: 16,
  },
  managerItemName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  managerItemSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  managerRoleBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  managerRoleBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  checkboxBoxSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  checkboxTick: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: 'bold',
  },

  badgeYouManage: {
    backgroundColor: '#CCFBF1',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  badgeYouManageText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0F766E',
  },
});
