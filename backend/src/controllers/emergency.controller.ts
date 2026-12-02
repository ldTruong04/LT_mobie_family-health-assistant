import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import { pool } from '../config/db';

// Danh sách các cảnh báo SOS đang hoạt động trong hệ thống
export const activeSOSAlerts: any[] = [];

export const triggerSOS = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.userId;
  const { familyId, familyMemberId, latitude, longitude, address, message } = req.body;

  if (!familyId || !familyMemberId) {
    res.status(400).json({ message: 'Thiếu thông tin gia đình hoặc thành viên phát tín hiệu SOS.' });
    return;
  }

  try {
    // 1. Lấy thông tin hồ sơ y tế khẩn cấp của thành viên (Medical ID)
    const memberRes = await pool.query(
      `SELECT fm.id, fm.display_name, fm.relationship, fm.role,
              u.full_name, u.phone, u.blood_type, u.allergies, u.underlying_conditions, u.date_of_birth,
              u.emergency_phone, u.emergency_contact_name
       FROM family_members fm
       LEFT JOIN users u ON fm.user_id = u.id
       WHERE fm.id = $1`,
      [familyMemberId]
    );

    const member = memberRes.rows[0];

    // 2. Lấy danh sách thuốc đang sử dụng gần nhất
    const medsRes = await pool.query(
      `SELECT m.name, m.dosage, m.frequency, m.instructions
       FROM medications m
       JOIN prescriptions p ON m.prescription_id = p.id
       JOIN medical_records mr ON p.medical_record_id = mr.id
       WHERE mr.family_member_id = $1
       ORDER BY mr.examination_date DESC LIMIT 5`,
      [familyMemberId]
    );

    // 3. Lấy số điện thoại khẩn cấp của Trưởng nhóm / Phó nhóm trong gia đình
    const contactsRes = await pool.query(
      `SELECT fm.display_name, u.phone, fm.role
       FROM family_members fm
       JOIN users u ON fm.user_id = u.id
       WHERE fm.family_id = $1 AND fm.role IN ('owner', 'deputy') AND fm.id != $2`,
      [familyId, familyMemberId]
    );

    const lat = Number(latitude) || null;
    const lng = Number(longitude) || null;
    const mapUrl = lat && lng
      ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
      : 'https://www.google.com/maps';

    const sosPayload = {
      alertId: `sos_${Date.now()}`,
      familyId,
      familyMemberId,
      senderName: member?.display_name || member?.full_name || 'Thành viên gia đình',
      triggeredAt: new Date().toISOString(),
      location: {
        latitude: lat,
        longitude: lng,
        address: address || (lat && lng ? `Tọa độ GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})` : 'Vị trí hiện tại của thiết bị'),
        mapUrl,
      },
      mapUrl,
      emergencyPhone: member?.emergency_phone || undefined,
      emergencyContactName: member?.emergency_contact_name || undefined,
      message: message || 'Khẩn cấp! Tôi cần hỗ trợ y tế ngay lập tức!',
      emergencyMedicalId: {
        bloodType: member?.blood_type || 'Chưa cập nhật',
        allergies: member?.allergies || 'Chưa ghi nhận dị ứng',
        underlyingConditions: member?.underlying_conditions || 'Chưa ghi nhận',
        activeMedications: medsRes.rows || [],
        emergencyContacts: contactsRes.rows || [],
      },
    };

    activeSOSAlerts.unshift(sosPayload);
    if (activeSOSAlerts.length > 30) {
      activeSOSAlerts.pop();
    }

    res.status(200).json({
      success: true,
      message: 'Tín hiệu SOS và định vị đã được phát đến toàn bộ người thân trong gia đình.',
      sosAlert: sosPayload,
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi kích hoạt cảnh báo SOS.', error: (error as Error).message });
  }
};

export const getActiveSOSAlerts = async (req: AuthRequest, res: Response): Promise<void> => {
  const { familyId } = req.params;
  const alerts = activeSOSAlerts.filter((a) => a.familyId === familyId);
  res.status(200).json({ success: true, alerts });
};

export const getEmergencyMedicalId = async (req: AuthRequest, res: Response): Promise<void> => {
  const { memberId } = req.params;

  try {
    const memberRes = await pool.query(
      `SELECT fm.id, fm.display_name, fm.relationship, fm.role,
              u.full_name, u.phone, u.blood_type, u.allergies, u.underlying_conditions, u.date_of_birth,
              u.emergency_phone, u.emergency_contact_name
       FROM family_members fm
       LEFT JOIN users u ON fm.user_id = u.id
       WHERE fm.id = $1`,
      [memberId]
    );

    if (memberRes.rows.length === 0) {
      res.status(404).json({ message: 'Không tìm thấy hồ sơ thành viên.' });
      return;
    }

    const member = memberRes.rows[0];

    const medsRes = await pool.query(
      `SELECT m.name, m.dosage, m.frequency, m.instructions
       FROM medications m
       JOIN prescriptions p ON m.prescription_id = p.id
       JOIN medical_records mr ON p.medical_record_id = mr.id
       WHERE mr.family_member_id = $1
       ORDER BY mr.examination_date DESC LIMIT 5`,
      [memberId]
    );

    const emergencyContacts = member.emergency_phone ? [
      {
        display_name: member.emergency_contact_name || 'Người thân',
        phone: member.emergency_phone,
        relationship: 'Khẩn cấp',
      }
    ] : [];

    res.status(200).json({
      success: true,
      medicalId: {
        id: member.id,
        fullName: member.full_name || member.display_name,
        relationship: member.relationship,
        bloodType: member.blood_type || 'Chưa cập nhật',
        allergies: member.allergies || 'Không có',
        underlyingConditions: member.underlying_conditions || 'Không có',
        activeMedications: medsRes.rows || [],
        emergencyContacts,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Lỗi khi tải thẻ y tế khẩn cấp.', error: (error as Error).message });
  }
};
