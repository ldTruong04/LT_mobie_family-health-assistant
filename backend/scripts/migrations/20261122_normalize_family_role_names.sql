-- Chuẩn hóa tên vai trò hiển thị trong dữ liệu gia đình.
-- Role kỹ thuật owner/deputy/member được giữ nguyên để không đổi RBAC.
UPDATE family_members
SET relationship = regexp_replace(
  regexp_replace(COALESCE(relationship, ''), 'Chủ hộ', 'Trưởng nhóm', 'gi'),
  'Phó chủ hộ|Phó chủ',
  'Phó nhóm',
  'gi'
)
WHERE COALESCE(relationship, '') ILIKE '%Chủ hộ%'
   OR COALESCE(relationship, '') ILIKE '%Phó chủ hộ%'
   OR COALESCE(relationship, '') ILIKE '%Phó chủ%';
