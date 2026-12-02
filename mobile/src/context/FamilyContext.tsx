import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback, useMemo, useRef } from 'react';
import { MyFamilyItem } from '../types';
import { familyService } from '../api/family.service';
import { useAuth } from './AuthContext';
import { sendNewMemberNotification } from '../utils/notifications';

export interface ActiveMemberInfo {
  memberId: string;
  displayName: string;
  familyId: string;
  familyName: string;
  role: string;
  relationship?: string;
  userId?: string | null;
  dateOfBirth?: string | null;
  isDependent?: boolean;
  managedBy?: string | null;
  managerIds?: string[];
}

interface FamilyContextType {
  families: MyFamilyItem[];
  activeMember: ActiveMemberInfo | null;
  selfMember: MyFamilyItem | null;
  currentUserRole: 'owner' | 'deputy' | 'member';
  canOperateMember: (target?: MyFamilyItem | ActiveMemberInfo | string | null) => boolean;
  canOperateActiveMember: boolean;
  isLoading: boolean;
  refreshFamilies: () => Promise<void>;
  setActiveMember: (member: ActiveMemberInfo | null) => void;
}

const FamilyContext = createContext<FamilyContextType | undefined>(undefined);

export const FamilyProvider = ({ children }: { children: ReactNode }) => {
  const { isAuthenticated, user } = useAuth();
  const [families, setFamilies] = useState<MyFamilyItem[]>([]);
  const [activeMember, setActiveMember] = useState<ActiveMemberInfo | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const lastUserIdRef = useRef<string | undefined>(undefined);
  const activeMemberRef = useRef<ActiveMemberInfo | null>(activeMember);
  const knownMemberIdsRef = useRef<Set<string>>(new Set());
  const knownFamilyIdRef = useRef<string | null>(null);
  const isInitialLoadRef = useRef<boolean>(true);

  useEffect(() => {
    activeMemberRef.current = activeMember;
  }, [activeMember]);

  const refreshFamilies = useCallback(async () => {
    if (!isAuthenticated) {
      setFamilies([]);
      setActiveMember(null);
      return;
    }

    // Chỉ hiển thị loading ở lần đầu tải để không làm giật màn hình khi sync ngầm
    setFamilies((prev) => {
      if (prev.length === 0) setIsLoading(true);
      return prev;
    });

    try {
      const list = await familyService.getMyFamilies();
      const sortedList = [...list].sort((a, b) => {
        const roleOrder = (r?: string) => (r === 'owner' ? 1 : r === 'deputy' ? 2 : 3);
        return roleOrder(a.role) - roleOrder(b.role);
      });

      const currentFamId = sortedList[0]?.family_id || null;
      const currentFamName = sortedList[0]?.family_name || 'Gia đình';
      const selfItem = sortedList.find(
        (f) =>
          f &&
          (String((f as any).user_id || '').toLowerCase() === String(user?.id || '').toLowerCase() ||
            (user?.fullName && f.display_name?.trim().toLowerCase() === user.fullName?.trim().toLowerCase()) ||
            (user?.full_name && f.display_name?.trim().toLowerCase() === user.full_name?.trim().toLowerCase()))
      );

      // Phát hiện thay đổi nhóm hoặc thành viên mới tham gia nhóm theo thời gian thực
      if (!isInitialLoadRef.current) {
        if (knownFamilyIdRef.current && currentFamId && knownFamilyIdRef.current !== currentFamId) {
          // Trường hợp 1: Chính người dùng vừa tham gia hoặc chuyển sang nhóm gia đình mới
          sendNewMemberNotification({
            title: '🎉 Tham gia nhóm gia đình thành công',
            body: `Bạn đã tham gia thành công vào nhóm "${currentFamName}" với vai trò ${selfItem?.relationship || (selfItem?.role === 'owner' ? 'Trưởng nhóm' : 'Thành viên')}!`,
            data: { familyId: currentFamId },
          });
        } else if (knownFamilyIdRef.current === currentFamId && knownMemberIdsRef.current.size > 0) {
          // Trường hợp 2: Vẫn ở trong cùng một nhóm, có người khác mới tham gia nhóm của bạn
          const brandNewMembers = sortedList.filter(
            (m) => !knownMemberIdsRef.current.has(m.member_id) && m.user_id !== user?.id
          );
          if (brandNewMembers.length > 0) {
            brandNewMembers.forEach((newMem) => {
              sendNewMemberNotification({
                title: '👋 Thành viên mới gia nhập gia đình',
                body: `${newMem.display_name} (${newMem.relationship || newMem.role}) vừa tham gia nhóm gia đình của bạn!`,
                data: { memberId: newMem.member_id, familyId: newMem.family_id },
              });
            });
          }
        }
      }
      knownFamilyIdRef.current = currentFamId;
      knownMemberIdsRef.current = new Set(sortedList.map((m) => m.member_id));
      isInitialLoadRef.current = false;

      setFamilies(sortedList);

      if (sortedList.length > 0) {
        const userChanged = user?.id && lastUserIdRef.current !== user.id;
        if (user?.id) {
          lastUserIdRef.current = user.id;
        }

        const selfMatch = user?.id
          ? sortedList.find(
              (f) => f && String((f as any).user_id || '').toLowerCase() === String(user.id).toLowerCase()
            ) ||
            sortedList.find(
              (f) =>
                f &&
                ((user.fullName && f.display_name?.trim().toLowerCase() === user.fullName?.trim().toLowerCase()) ||
                  (user.full_name && f.display_name?.trim().toLowerCase() === user.full_name?.trim().toLowerCase()))
            )
          : undefined;

        const currentActive = activeMemberRef.current;
        if (!currentActive || userChanged) {
          const target = selfMatch || sortedList[0];
          setActiveMember({
            memberId: target.member_id,
            displayName: target.display_name,
            familyId: target.family_id,
            familyName: target.family_name,
            role: target.role,
            relationship: target.relationship,
            userId: (target as any).user_id,
            dateOfBirth: (target as any).date_of_birth,
            isDependent: target.is_dependent,
            managedBy: target.managed_by,
            managerIds: target.manager_ids || target.managerIds,
          });
        } else {
          const matched = sortedList.find((f) => f.member_id === currentActive.memberId);
          const fallback = selfMatch || sortedList[0];
          const chosen = matched || fallback;
          const nextActive = {
            memberId: chosen.member_id,
            displayName: chosen.display_name,
            familyId: chosen.family_id,
            familyName: chosen.family_name,
            role: chosen.role,
            relationship: chosen.relationship,
            userId: (chosen as any).user_id,
            dateOfBirth: (chosen as any).date_of_birth,
            isDependent: chosen.is_dependent,
            managedBy: chosen.managed_by,
            managerIds: chosen.manager_ids || chosen.managerIds,
          };
          const unchanged =
            currentActive.memberId === nextActive.memberId &&
            currentActive.displayName === nextActive.displayName &&
            currentActive.familyId === nextActive.familyId &&
            currentActive.familyName === nextActive.familyName &&
            currentActive.role === nextActive.role &&
            currentActive.relationship === nextActive.relationship &&
            currentActive.userId === nextActive.userId &&
            currentActive.dateOfBirth === nextActive.dateOfBirth &&
            currentActive.isDependent === nextActive.isDependent &&
            currentActive.managedBy === nextActive.managedBy;

          if (!unchanged) {
            setActiveMember(nextActive);
          }
        }
      } else {
        setActiveMember(null);
      }
    } catch (error) {
      console.warn('Lỗi lấy danh sách gia đình:', error);
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, user?.id, user?.fullName, user?.full_name]);

  useEffect(() => {
    if (isAuthenticated) {
      refreshFamilies();
      // Đồng bộ thời gian thực mỗi 5 giây
      const pollTimer = setInterval(() => {
        refreshFamilies();
      }, 5000);
      return () => clearInterval(pollTimer);
    } else {
      lastUserIdRef.current = undefined;
      isInitialLoadRef.current = true;
      knownMemberIdsRef.current.clear();
      knownFamilyIdRef.current = null;
      setFamilies([]);
      setActiveMember(null);
    }
  }, [isAuthenticated, user?.id, refreshFamilies]);

  const selfMember = useMemo(() => {
    if (!user?.id || families.length === 0) return null;
    if (families.length === 1 && !families[0].family_id) {
      return families[0];
    }
    const currentFamId = activeMember?.familyId || families[0]?.family_id || null;
    return (
      families.find(
        (f) =>
          f &&
          (f.family_id || null) === currentFamId &&
          (String((f as any).user_id || '').toLowerCase() === String(user.id).toLowerCase() ||
            (!f.is_dependent &&
              !f.user_id &&
              ((user.fullName && f.display_name?.trim().toLowerCase() === user.fullName?.trim().toLowerCase()) ||
                (user.full_name && f.display_name?.trim().toLowerCase() === user.full_name?.trim().toLowerCase()))))
      ) || null
    );
  }, [families, activeMember?.familyId, user?.id, user?.fullName, user?.full_name]);

  const currentUserRole: 'owner' | 'deputy' | 'member' = useMemo(() => {
    const rawRole = selfMember?.role || 'member';
    if (rawRole === 'owner' || rawRole === 'deputy') return rawRole;
    return 'member';
  }, [selfMember]);

  const canOperateMember = useCallback(
    (target?: MyFamilyItem | ActiveMemberInfo | string | null): boolean => {
      // Nếu người dùng mới tạo tài khoản chưa tham gia nhóm gia đình nào -> Toàn quyền trên hồ sơ cá nhân của mình
      const hasJoinedFamily = families.some((f) => Boolean(f.family_id));
      if (!hasJoinedFamily) {
        return true;
      }

      let candidate = target;
      if (!candidate) {
        if (!activeMember) return true;
        candidate = activeMember;
      }

      // Trưởng nhóm có toàn quyền quản lý mọi thành viên trong nhóm
      if (currentUserRole === 'owner') {
        return true;
      }

      // Tìm MyFamilyItem tương ứng trong danh sách gia đình
      let item: MyFamilyItem | undefined;
      if (typeof candidate === 'string') {
        item = families.find((f) => f.member_id === candidate);
      } else if ('member_id' in candidate) {
        item = candidate as MyFamilyItem;
      } else if ('memberId' in candidate) {
        item = families.find((f) => f.member_id === candidate.memberId);
      }

      if (!item) {
        if (typeof candidate === 'object' && candidate && 'userId' in candidate) {
          if (user?.id && candidate.userId && String(candidate.userId).toLowerCase() === String(user.id).toLowerCase()) {
            return true;
          }
        }
        if (typeof candidate === 'object' && candidate && 'familyId' in candidate && !candidate.familyId) {
          return true;
        }
        return false;
      }

      // Nếu hồ sơ cá nhân độc lập chưa thuộc nhóm gia đình nào
      if (!item.family_id) {
        return true;
      }

      // 1. Thao tác với chính mình
      const isSelf =
        (user?.id && item.user_id && String(item.user_id).toLowerCase() === String(user.id).toLowerCase()) ||
        (selfMember && item.member_id === selfMember.member_id);
      if (isSelf) {
        return true;
      }

      // 2. Phó nhóm: có quyền thao tác với thành viên thường và thành viên phụ thuộc (không được sửa Trưởng nhóm hoặc Phó nhóm khác)
      if (currentUserRole === 'deputy') {
        return Boolean(item.is_dependent) || item.role === 'member';
      }

      // 3. Thành viên thường: chỉ thao tác được với thành viên phụ thuộc do mình phụ trách
      if (item.is_dependent) {
        const currentUserId = user?.id ? String(user.id).toLowerCase() : '';
        const selfMemberId = selfMember?.member_id ? String(selfMember.member_id).toLowerCase() : '';
        const managedBy = String(item.managed_by || '').toLowerCase();
        const managerIds = (item.manager_ids || item.managerIds || []).map((m: any) => String(m).toLowerCase());

        const isManager =
          (currentUserId && managedBy === currentUserId) ||
          (selfMemberId && managedBy === selfMemberId) ||
          (currentUserId && managerIds.includes(currentUserId)) ||
          (selfMemberId && managerIds.includes(selfMemberId));

        return !!isManager;
      }

      // 4. Đối với thành viên độc lập khác trong nhóm: chỉ có quyền XEM (Read-only)
      return false;
    },
    [families, activeMember, currentUserRole, user?.id, selfMember]
  );

  const canOperateActiveMember = useMemo(() => {
    const hasJoinedFamily = families.some((f) => Boolean(f.family_id));
    if (!hasJoinedFamily) return true;
    if (!activeMember || !activeMember.familyId) return true;
    return canOperateMember(activeMember);
  }, [families, activeMember, canOperateMember]);

  return (
    <FamilyContext.Provider
      value={{
        families,
        activeMember,
        selfMember,
        currentUserRole,
        canOperateMember,
        canOperateActiveMember,
        isLoading,
        refreshFamilies,
        setActiveMember,
      }}
    >
      {children}
    </FamilyContext.Provider>
  );
};

export const useFamily = (): FamilyContextType => {
  const context = useContext(FamilyContext);
  if (!context) {
    throw new Error('useFamily phải được sử dụng bên trong FamilyProvider');
  }
  return context;
};
