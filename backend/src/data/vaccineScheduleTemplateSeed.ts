// Dữ liệu khởi tạo danh mục lịch chuẩn; database là nguồn đọc khi tạo lịch cho hồ sơ.
export interface VaccineScheduleTemplateSeed {
  name: string;
  disease: string;
  doseOrder: number;
  doseName: string;
  ageMonths: number;
  ageDays?: number;
  ageGroup: string;
  advanceAlertDays: number;
  recurrenceMonths?: number;
  isActive?: boolean;
}

export const vaccineScheduleTemplateSeed: VaccineScheduleTemplateSeed[] = [
  { name: 'Vắc xin lao (BCG)', disease: 'Lao', doseOrder: 1, doseName: 'Mũi duy nhất (trong tháng đầu)', ageMonths: 1, ageGroup: 'Trong tháng đầu', advanceAlertDays: 3 },
  { name: 'Vắc xin viêm gan B sơ sinh', disease: 'Viêm gan B', doseOrder: 1, doseName: 'Liều sơ sinh (trong 24 giờ đầu)', ageMonths: 0, ageGroup: 'Sơ sinh', advanceAlertDays: 1 },
  { name: 'Vắc xin phối hợp 5 trong 1 (DPT-VGB-Hib)', disease: 'Bạch hầu, ho gà, uốn ván, viêm gan B, Hib', doseOrder: 1, doseName: 'Mũi 1', ageMonths: 2, ageGroup: '2 tháng tuổi', advanceAlertDays: 3 },
  { name: 'Vắc xin bại liệt uống (OPV)', disease: 'Bại liệt', doseOrder: 1, doseName: 'Uống lần 1', ageMonths: 2, ageGroup: '2 tháng tuổi', advanceAlertDays: 3 },
  { name: 'Vắc xin Rota (uống)', disease: 'Tiêu chảy do vi rút Rota', doseOrder: 1, doseName: 'Uống lần 1', ageMonths: 2, ageGroup: '2 tháng tuổi', advanceAlertDays: 3 },
  { name: 'Vắc xin phế cầu (PCV)', disease: 'Bệnh do phế cầu', doseOrder: 1, doseName: 'Mũi 1', ageMonths: 2, ageGroup: '2 tháng tuổi', advanceAlertDays: 3 },
  { name: 'Vắc xin phối hợp 5 trong 1 (DPT-VGB-Hib)', disease: 'Bạch hầu, ho gà, uốn ván, viêm gan B, Hib', doseOrder: 2, doseName: 'Mũi 2', ageMonths: 3, ageGroup: '3 tháng tuổi', advanceAlertDays: 3 },
  { name: 'Vắc xin bại liệt uống (OPV)', disease: 'Bại liệt', doseOrder: 2, doseName: 'Uống lần 2', ageMonths: 3, ageGroup: '3 tháng tuổi', advanceAlertDays: 3 },
  { name: 'Vắc xin phối hợp 5 trong 1 (DPT-VGB-Hib)', disease: 'Bạch hầu, ho gà, uốn ván, viêm gan B, Hib', doseOrder: 3, doseName: 'Mũi 3', ageMonths: 4, ageGroup: '4 tháng tuổi', advanceAlertDays: 3 },
  { name: 'Vắc xin bại liệt uống (OPV)', disease: 'Bại liệt', doseOrder: 3, doseName: 'Uống lần 3', ageMonths: 4, ageGroup: '4 tháng tuổi', advanceAlertDays: 3 },
  { name: 'Vắc xin bại liệt tiêm (IPV)', disease: 'Bại liệt', doseOrder: 1, doseName: 'Mũi 1', ageMonths: 5, ageGroup: '5 tháng tuổi', advanceAlertDays: 3 },
  { name: 'Vắc xin Rota (uống)', disease: 'Tiêu chảy do vi rút Rota', doseOrder: 2, doseName: 'Uống lần 2 (hoàn thành trước 6 tháng)', ageMonths: 3, ageGroup: '3 tháng tuổi', advanceAlertDays: 3 },
  { name: 'Vắc xin sởi', disease: 'Sởi', doseOrder: 1, doseName: 'Mũi 1', ageMonths: 9, ageGroup: '9 tháng tuổi', advanceAlertDays: 7 },
  { name: 'Vắc xin bại liệt tiêm (IPV)', disease: 'Bại liệt', doseOrder: 2, doseName: 'Mũi 2', ageMonths: 9, ageGroup: '9 tháng tuổi', advanceAlertDays: 7 },
  { name: 'Vắc xin viêm não Nhật Bản', disease: 'Viêm não Nhật Bản', doseOrder: 1, doseName: 'Mũi 1', ageMonths: 12, ageGroup: 'Đủ 1 tuổi', advanceAlertDays: 7 },
  { name: 'Vắc xin viêm não Nhật Bản', disease: 'Viêm não Nhật Bản', doseOrder: 2, doseName: 'Mũi 2 (sau mũi 1 từ 1–2 tuần)', ageMonths: 12, ageDays: 14, ageGroup: '1 tuổi + 1–2 tuần', advanceAlertDays: 7 },
  { name: 'Vắc xin phế cầu (PCV)', disease: 'Bệnh do phế cầu', doseOrder: 2, doseName: 'Mũi 2 (ít nhất 2 tháng sau mũi 1)', ageMonths: 4, ageGroup: '4 tháng tuổi hoặc theo lịch cơ sở tiêm', advanceAlertDays: 7 },
  { name: 'Vắc xin phối hợp có thành phần sởi và rubella', disease: 'Sởi, rubella', doseOrder: 2, doseName: 'Mũi nhắc', ageMonths: 18, ageGroup: '18 tháng tuổi', advanceAlertDays: 7 },
  { name: 'Vắc xin phối hợp có thành phần bạch hầu, ho gà, uốn ván', disease: 'Bạch hầu, ho gà, uốn ván', doseOrder: 4, doseName: 'Mũi nhắc', ageMonths: 18, ageGroup: '18 tháng tuổi', advanceAlertDays: 7 },
  { name: 'Vắc xin viêm não Nhật Bản', disease: 'Viêm não Nhật Bản', doseOrder: 3, doseName: 'Mũi 3 (1 năm sau mũi 1)', ageMonths: 24, ageGroup: '2 tuổi', advanceAlertDays: 7 },
  { name: 'Vắc xin phối hợp có thành phần bạch hầu giảm liều', disease: 'Bạch hầu, uốn ván, ho gà (tùy loại vắc xin)', doseOrder: 5, doseName: 'Mũi nhắc lần 2', ageMonths: 84, ageGroup: '7 tuổi', advanceAlertDays: 14 },
  { name: 'Vắc xin phối hợp bạch hầu-ho gà-uốn ván (Tdap)', disease: 'Bạch hầu, ho gà, uốn ván', doseOrder: 6, doseName: 'Mũi nhắc tuổi thiếu niên', ageMonths: 120, ageGroup: '10–13 tuổi', advanceAlertDays: 14, recurrenceMonths: 120 },
  // Các mốc tham khảo theo danh mục bệnh viện người dùng cung cấp.
  // Các dòng có nhãn dịch vụ/tuỳ chọn là lựa chọn thay thế theo sản phẩm, không phải tiêm cộng dồn.
  { name: 'Vắc xin 6 trong 1 (nhắc DTaP-HepB-Hib)', disease: 'Bạch hầu, ho gà, uốn ván, viêm gan B, Hib', doseOrder: 4, doseName: 'Mũi nhắc (lựa chọn phác đồ 6 trong 1)', ageMonths: 18, ageGroup: '18 tháng • phác đồ dịch vụ', advanceAlertDays: 7 },
  { name: 'Vắc xin phối hợp 4 trong 1 (DTaP-IPV)', disease: 'Bạch hầu, ho gà, uốn ván, bại liệt', doseOrder: 5, doseName: 'Mũi nhắc tiền học đường', ageMonths: 48, ageGroup: '4–6 tuổi • phác đồ dịch vụ', advanceAlertDays: 14 },
  { name: 'Vắc xin Hib đơn giá (chỉ khi chưa đủ Hib trong vắc xin phối hợp)', disease: 'Bệnh do Hib', doseOrder: 1, doseName: 'Liều 1', ageMonths: 2, ageGroup: 'Lựa chọn thay thế • 2 đến dưới 12 tháng', advanceAlertDays: 3 },
  { name: 'Vắc xin Hib đơn giá (chỉ khi chưa đủ Hib trong vắc xin phối hợp)', disease: 'Bệnh do Hib', doseOrder: 2, doseName: 'Liều 2 (cách liều trước tối thiểu 8 tuần)', ageMonths: 4, ageGroup: 'Lựa chọn thay thế • 2 đến dưới 12 tháng', advanceAlertDays: 3 },
  { name: 'Vắc xin Hib đơn giá (chỉ khi chưa đủ Hib trong vắc xin phối hợp)', disease: 'Bệnh do Hib', doseOrder: 3, doseName: 'Liều 3 (cách liều trước tối thiểu 8 tuần)', ageMonths: 6, ageGroup: 'Lựa chọn thay thế • 2 đến dưới 12 tháng', advanceAlertDays: 3 },
  { name: 'Vắc xin bại liệt tiêm (IPV, phác đồ dịch vụ)', disease: 'Bại liệt', doseOrder: 1, doseName: 'Mũi 1', ageMonths: 2, ageGroup: 'Lựa chọn dịch vụ thay OPV/IPV của TCMR', advanceAlertDays: 3 },
  { name: 'Vắc xin bại liệt tiêm (IPV, phác đồ dịch vụ)', disease: 'Bại liệt', doseOrder: 2, doseName: 'Mũi 2', ageMonths: 3, ageGroup: 'Lựa chọn dịch vụ thay OPV/IPV của TCMR', advanceAlertDays: 3 },
  { name: 'Vắc xin bại liệt tiêm (IPV, phác đồ dịch vụ)', disease: 'Bại liệt', doseOrder: 3, doseName: 'Mũi 3', ageMonths: 4, ageGroup: 'Lựa chọn dịch vụ thay OPV/IPV của TCMR', advanceAlertDays: 3 },
  { name: 'Vắc xin bại liệt tiêm (IPV, phác đồ dịch vụ)', disease: 'Bại liệt', doseOrder: 4, doseName: 'Mũi nhắc', ageMonths: 18, ageGroup: 'Lựa chọn dịch vụ thay OPV/IPV của TCMR', advanceAlertDays: 7 },
  { name: 'Vắc xin Rotarix (uống)', disease: 'Tiêu chảy do Rotavirus', doseOrder: 1, doseName: 'Liều 1 (từ 6 tuần tuổi)', ageMonths: 0, ageDays: 42, ageGroup: 'Phác đồ Rotarix • lựa chọn dịch vụ', advanceAlertDays: 3 },
  { name: 'Vắc xin Rotarix (uống)', disease: 'Tiêu chảy do Rotavirus', doseOrder: 2, doseName: 'Liều 2 (cách liều 1 ít nhất 4 tuần)', ageMonths: 2, ageGroup: 'Phác đồ Rotarix • hoàn tất trước 24 tuần', advanceAlertDays: 3 },
  { name: 'Vắc xin Rota (Rotateq, uống)', disease: 'Tiêu chảy do Rotavirus', doseOrder: 1, doseName: 'Liều 1 (7–12 tuần tuổi)', ageMonths: 2, ageGroup: 'Phác đồ Rotateq • lựa chọn dịch vụ', advanceAlertDays: 3 },
  { name: 'Vắc xin Rota (Rotateq, uống)', disease: 'Tiêu chảy do Rotavirus', doseOrder: 2, doseName: 'Liều 2 (cách liều trước ít nhất 1 tháng)', ageMonths: 3, ageGroup: 'Phác đồ Rotateq • hoàn tất trước 32 tuần', advanceAlertDays: 3 },
  { name: 'Vắc xin Rota (Rotateq, uống)', disease: 'Tiêu chảy do Rotavirus', doseOrder: 3, doseName: 'Liều 3 (cách liều trước ít nhất 1 tháng)', ageMonths: 4, ageGroup: 'Phác đồ Rotateq • hoàn tất trước 32 tuần', advanceAlertDays: 3 },
  { name: 'Vắc xin phế cầu (PCV, phác đồ 3+1 tham khảo)', disease: 'Bệnh do phế cầu', doseOrder: 3, doseName: 'Mũi 3 (cách mũi 2 tối thiểu 1 tháng)', ageMonths: 4, ageGroup: 'Lựa chọn dịch vụ • theo sản phẩm', advanceAlertDays: 3 },
  { name: 'Vắc xin phế cầu (PCV, phác đồ 3+1 tham khảo)', disease: 'Bệnh do phế cầu', doseOrder: 4, doseName: 'Mũi nhắc (ít nhất 6 tháng sau mũi 3)', ageMonths: 12, ageGroup: 'Lựa chọn dịch vụ • theo sản phẩm', advanceAlertDays: 7 },
  { name: 'Vắc xin cúm mùa', disease: 'Cúm mùa', doseOrder: 1, doseName: 'Liều đầu tiên', ageMonths: 6, ageGroup: 'Từ 6 tháng • nhắc hằng năm theo cơ sở tiêm', advanceAlertDays: 7 },
  { name: 'Vắc xin cúm mùa', disease: 'Cúm mùa', doseOrder: 2, doseName: 'Liều 2 (nếu là lần đầu tiêm, cách liều 1 ít nhất 1 tháng)', ageMonths: 7, ageGroup: 'Lần đầu tiêm khi trẻ dưới 9 tuổi', advanceAlertDays: 7, recurrenceMonths: 12 },
  { name: 'Vắc xin não mô cầu BC', disease: 'Bệnh do não mô cầu nhóm B và C', doseOrder: 1, doseName: 'Mũi 1', ageMonths: 6, ageGroup: 'Từ 6 tháng • phác đồ dịch vụ', advanceAlertDays: 7 },
  { name: 'Vắc xin não mô cầu BC', disease: 'Bệnh do não mô cầu nhóm B và C', doseOrder: 2, doseName: 'Mũi 2 (sau 6–8 tuần)', ageMonths: 8, ageGroup: 'Phác đồ dịch vụ', advanceAlertDays: 7, recurrenceMonths: 36 },
  { name: 'Vắc xin sởi-quai bị-rubella (MMR)', disease: 'Sởi, quai bị, rubella', doseOrder: 1, doseName: 'Mũi 1', ageMonths: 15, ageGroup: 'Từ 12 tháng • lựa chọn dịch vụ', advanceAlertDays: 7 },
  { name: 'Vắc xin sởi-quai bị-rubella (MMR)', disease: 'Sởi, quai bị, rubella', doseOrder: 2, doseName: 'Mũi nhắc (sau khoảng 4 năm)', ageMonths: 63, ageGroup: 'Lựa chọn dịch vụ • 4–6 tuổi', advanceAlertDays: 14 },
  { name: 'Vắc xin viêm não Nhật Bản (Imojev)', disease: 'Viêm não Nhật Bản', doseOrder: 1, doseName: 'Mũi 1', ageMonths: 9, ageGroup: 'Phác đồ Imojev • lựa chọn dịch vụ', advanceAlertDays: 7 },
  { name: 'Vắc xin viêm não Nhật Bản (Imojev)', disease: 'Viêm não Nhật Bản', doseOrder: 2, doseName: 'Mũi 2 (sau 1–2 năm)', ageMonths: 21, ageGroup: 'Phác đồ Imojev • lựa chọn dịch vụ', advanceAlertDays: 7 },
  { name: 'Vắc xin thủy đậu', disease: 'Thủy đậu', doseOrder: 1, doseName: 'Mũi 1', ageMonths: 12, ageGroup: 'Từ 12 tháng • phác đồ tùy sản phẩm', advanceAlertDays: 7 },
  { name: 'Vắc xin thủy đậu', disease: 'Thủy đậu', doseOrder: 2, doseName: 'Mũi 2 (nếu sản phẩm/độ tuổi yêu cầu)', ageMonths: 15, ageGroup: 'Phác đồ tùy sản phẩm', advanceAlertDays: 7 },
  { name: 'Vắc xin viêm gan A', disease: 'Viêm gan A', doseOrder: 1, doseName: 'Mũi 1', ageMonths: 12, ageGroup: 'Từ 12 tháng • lựa chọn dịch vụ', advanceAlertDays: 7 },
  { name: 'Vắc xin viêm gan A', disease: 'Viêm gan A', doseOrder: 2, doseName: 'Mũi 2 (theo khoảng cách của sản phẩm)', ageMonths: 18, ageGroup: 'Lựa chọn dịch vụ', advanceAlertDays: 7 },
  { name: 'Vắc xin phối hợp viêm gan A+B', disease: 'Viêm gan A và B', doseOrder: 1, doseName: 'Liều 1', ageMonths: 12, ageGroup: 'Từ 12 tháng • lựa chọn dịch vụ', advanceAlertDays: 7 },
  { name: 'Vắc xin phối hợp viêm gan A+B', disease: 'Viêm gan A và B', doseOrder: 2, doseName: 'Liều 2 (sau 6 tháng)', ageMonths: 18, ageGroup: 'Lựa chọn dịch vụ', advanceAlertDays: 7 },
  { name: 'Vắc xin não mô cầu ACWY', disease: 'Bệnh do não mô cầu A, C, W, Y', doseOrder: 1, doseName: 'Mũi 1', ageMonths: 24, ageGroup: 'Từ 2 tuổi • lựa chọn dịch vụ', advanceAlertDays: 7 },
  { name: 'Vắc xin thương hàn', disease: 'Thương hàn', doseOrder: 1, doseName: 'Mũi 1 (khi có chỉ định/nguy cơ)', ageMonths: 24, ageGroup: 'Từ 2 tuổi • không phải lịch thường quy', advanceAlertDays: 7, isActive: false },
  { name: 'Vắc xin HPV (Gardasil, phác đồ 3 liều tham khảo)', disease: 'Bệnh do HPV', doseOrder: 1, doseName: 'Liều 1', ageMonths: 108, ageGroup: 'Từ 9 tuổi • cần xác nhận loại vắc xin', advanceAlertDays: 14 },
  { name: 'Vắc xin HPV (Gardasil, phác đồ 3 liều tham khảo)', disease: 'Bệnh do HPV', doseOrder: 2, doseName: 'Liều 2 (sau 2 tháng)', ageMonths: 110, ageGroup: 'Phác đồ tham khảo', advanceAlertDays: 14 },
  { name: 'Vắc xin HPV (Gardasil, phác đồ 3 liều tham khảo)', disease: 'Bệnh do HPV', doseOrder: 3, doseName: 'Liều 3 (sau liều 2 khoảng 4 tháng)', ageMonths: 114, ageGroup: 'Phác đồ tham khảo', advanceAlertDays: 14 },
  { name: 'Vắc xin tả uống', disease: 'Bệnh tả', doseOrder: 1, doseName: 'Liều uống 1 (chỉ khi có chỉ định vùng nguy cơ)', ageMonths: 24, ageGroup: 'Từ 2 tuổi • lựa chọn nguy cơ', advanceAlertDays: 7, isActive: false },
  { name: 'Vắc xin tả uống', disease: 'Bệnh tả', doseOrder: 2, doseName: 'Liều uống 2 (sau 1–2 tuần)', ageMonths: 24, ageDays: 14, ageGroup: 'Phác đồ nguy cơ', advanceAlertDays: 7, recurrenceMonths: 24, isActive: false },
  { name: 'Vắc xin Zona thần kinh (Shingrix)', disease: 'Bệnh zona thần kinh', doseOrder: 1, doseName: 'Mũi 1 (từ 50 tuổi)', ageMonths: 600, ageGroup: 'Từ 50 tuổi • phác đồ dịch vụ', advanceAlertDays: 14 },
  { name: 'Vắc xin Zona thần kinh (Shingrix)', disease: 'Bệnh zona thần kinh', doseOrder: 2, doseName: 'Mũi 2 (cách mũi 1 từ 2–6 tháng)', ageMonths: 602, ageGroup: 'Từ 50 tuổi • hoàn tất sau 2-6 tháng', advanceAlertDays: 14 },
  { name: 'Vắc xin phế cầu người lớn (Prevenar 13 / Pneumovax 23)', disease: 'Bệnh do phế cầu', doseOrder: 5, doseName: 'Mũi nhắc người lớn / người cao tuổi', ageMonths: 600, ageGroup: 'Từ 50 tuổi trở lên • phác đồ dịch vụ', advanceAlertDays: 14 },
  { name: 'Vắc xin dại (dự phòng trước phơi nhiễm)', disease: 'Bệnh dại', doseOrder: 1, doseName: 'Liều 1 (ngày 0, theo chỉ định nguy cơ)', ageMonths: 0, ageGroup: 'Dự phòng trước phơi nhiễm • không tự tạo lịch thường quy', advanceAlertDays: 1, isActive: false },
  { name: 'Vắc xin dại (dự phòng trước phơi nhiễm)', disease: 'Bệnh dại', doseOrder: 2, doseName: 'Liều 2 (ngày 7)', ageMonths: 0, ageDays: 7, ageGroup: 'Dự phòng trước phơi nhiễm • không tự tạo lịch thường quy', advanceAlertDays: 1, isActive: false },
  { name: 'Vắc xin dại (dự phòng trước phơi nhiễm)', disease: 'Bệnh dại', doseOrder: 3, doseName: 'Liều 3 (ngày 21 hoặc 28)', ageMonths: 0, ageDays: 21, ageGroup: 'Dự phòng trước phơi nhiễm • không tự tạo lịch thường quy', advanceAlertDays: 1, isActive: false },
  { name: 'Vắc xin dại (sau phơi nhiễm)', disease: 'Bệnh dại', doseOrder: 1, doseName: 'Mũi ngày 0 (sau phơi nhiễm)', ageMonths: 0, ageGroup: 'Sau phơi nhiễm • chỉ tạo theo chỉ định y tế', advanceAlertDays: 0, isActive: false },
  { name: 'Vắc xin dại (sau phơi nhiễm)', disease: 'Bệnh dại', doseOrder: 2, doseName: 'Mũi ngày 3', ageMonths: 0, ageDays: 3, ageGroup: 'Sau phơi nhiễm • chỉ tạo theo chỉ định y tế', advanceAlertDays: 0, isActive: false },
  { name: 'Vắc xin dại (sau phơi nhiễm)', disease: 'Bệnh dại', doseOrder: 3, doseName: 'Mũi ngày 7', ageMonths: 0, ageDays: 7, ageGroup: 'Sau phơi nhiễm • chỉ tạo theo chỉ định y tế', advanceAlertDays: 0, isActive: false },
  { name: 'Vắc xin dại (sau phơi nhiễm)', disease: 'Bệnh dại', doseOrder: 4, doseName: 'Mũi ngày 14', ageMonths: 0, ageDays: 14, ageGroup: 'Sau phơi nhiễm • chỉ tạo theo chỉ định y tế', advanceAlertDays: 0, isActive: false },
  { name: 'Vắc xin dại (sau phơi nhiễm)', disease: 'Bệnh dại', doseOrder: 5, doseName: 'Mũi ngày 28', ageMonths: 0, ageDays: 28, ageGroup: 'Sau phơi nhiễm • chỉ tạo theo chỉ định y tế', advanceAlertDays: 0, isActive: false },
];

const diseaseKeyAliases: Array<{ match: RegExp; keys: string[] }> = [
  { match: /\blao\b/i, keys: ['bệnh lao'] },
  { match: /viêm gan b/i, keys: ['viêm gan siêu vi b'] },
  { match: /viêm gan a/i, keys: ['viêm gan siêu vi a'] },
  { match: /bạch hầu/i, keys: ['bạch hầu', 'ho gà', 'uốn ván'] },
  { match: /ho gà/i, keys: ['ho gà'] },
  { match: /uốn ván/i, keys: ['uốn ván'] },
  { match: /hib|haemophilus/i, keys: ['bệnh do vi khuẩn haemophilus influenzae type b (hib)'] },
  { match: /bại liệt/i, keys: ['bại liệt'] },
  { match: /rota/i, keys: ['tiêu chảy do vi rút rota'] },
  { match: /phế cầu/i, keys: ['bệnh do vi khuẩn phế cầu'] },
  { match: /cúm/i, keys: ['cúm mùa'] },
  { match: /não mô cầu.*b.*c/i, keys: ['bệnh do não mô cầu nhóm b và c'] },
  { match: /não mô cầu.*a.*c.*w.*y/i, keys: ['bệnh do não mô cầu các nhóm a, c, w và y'] },
  { match: /não mô cầu/i, keys: ['bệnh do não mô cầu'] },
  { match: /sởi/i, keys: ['sởi'] },
  { match: /quai bị/i, keys: ['quai bị'] },
  { match: /rubella/i, keys: ['rubella'] },
  { match: /viêm não nhật bản/i, keys: ['viêm não nhật bản'] },
  { match: /thủy đậu/i, keys: ['thủy đậu'] },
  { match: /zona/i, keys: ['bệnh zona thần kinh', 'giời leo / đau dây thần kinh hậu zona'] },
  { match: /thương hàn/i, keys: ['thương hàn'] },
  { match: /bệnh tả/i, keys: ['bệnh tả'] },
  { match: /bệnh dại/i, keys: ['bệnh dại'] },
  { match: /hpv/i, keys: ['nhiễm vi rút papilloma ở người (hpv)'] },
];

export interface VaccineScheduleCatalogSeed extends VaccineScheduleTemplateSeed {
  templateKey: string;
  legacyTemplateKey: string;
  planKey: string;
  diseaseKeys: string[];
  doseCount: number;
}

export function buildVaccineScheduleCatalogSeed(): VaccineScheduleCatalogSeed[] {
  const planKeyFor = (template: VaccineScheduleTemplateSeed) => `${template.disease.toLocaleLowerCase('vi')}::${template.name.toLocaleLowerCase('vi')}`;
  const doseCounts = new Map<string, number>();
  vaccineScheduleTemplateSeed.forEach((template) => {
    const planKey = planKeyFor(template);
    doseCounts.set(planKey, Math.max(doseCounts.get(planKey) || 0, template.doseOrder));
  });

  return vaccineScheduleTemplateSeed.map((template, index) => {
    const planKey = planKeyFor(template);
    const diseaseKeys = [...new Set(diseaseKeyAliases
      .filter(({ match }) => match.test(template.disease))
      .flatMap(({ keys }) => keys))];
    const legacyTemplateKey = `${planKey}::${template.doseOrder}::${template.ageGroup.toLocaleLowerCase('vi')}`;
    const templateKey = `${legacyTemplateKey}::${index + 1}`;
    return { ...template, planKey, templateKey, legacyTemplateKey, diseaseKeys, doseCount: doseCounts.get(planKey) || 1 };
  });
}
