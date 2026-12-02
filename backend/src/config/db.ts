import { Pool } from 'pg';
import dotenv from 'dotenv';
import crypto from 'crypto';
import { vaccineDiseaseInfoSeed } from '../data/vaccineDiseaseInfoSeed';
import { buildVaccineScheduleCatalogSeed } from '../data/vaccineScheduleTemplateSeed';

dotenv.config();

// Không ghi cứng chuỗi kết nối (có mật khẩu) trong code: cấu hình qua biến môi trường DATABASE_URL
// (Railway: DATABASE_URL=${{Postgres.DATABASE_URL}}), hoặc DB_HOST/DB_USER/... cho Postgres chạy trên máy.
const activeDbUrl = process.env.DATABASE_URL || undefined;
if (!activeDbUrl && !process.env.DB_HOST) {
  console.warn('⚠️ Chưa cấu hình DATABASE_URL — đang thử kết nối Postgres local (localhost:5432).');
}

export const pool = activeDbUrl
  ? new Pool({
      connectionString: activeDbUrl,
      ssl: { rejectUnauthorized: false },
      max: 10,
      idleTimeoutMillis: 30000,
    })
  : new Pool({
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || 'mysecretpassword',
      database: process.env.DB_NAME || 'family_health_db',
      max: 10,
      idleTimeoutMillis: 30000,
    });

let isPgConnected = false;

const initDbSchema = async () => {
  try {
    await pool.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        full_name VARCHAR(100) NOT NULL,
        email VARCHAR(100) UNIQUE,
        phone VARCHAR(15) UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        date_of_birth DATE,
        gender VARCHAR(10),
        blood_type VARCHAR(5),
        height NUMERIC(5,2),
        weight NUMERIC(5,2),
        allergies TEXT,
        underlying_conditions TEXT,
        fcm_token TEXT,
        otp_code VARCHAR(10),
        otp_expires_at TIMESTAMP WITH TIME ZONE,
        is_verified BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_code VARCHAR(10);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_expires_at TIMESTAMP WITH TIME ZONE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT FALSE;
      ALTER TABLE users ALTER COLUMN is_verified SET DEFAULT FALSE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT FALSE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS emergency_phone VARCHAR(20);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS emergency_contact_name VARCHAR(100);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;

      CREATE TABLE IF NOT EXISTS pending_registrations (
        email VARCHAR(100) PRIMARY KEY,
        full_name VARCHAR(100) NOT NULL,
        phone VARCHAR(20),
        password_hash VARCHAR(255) NOT NULL,
        otp_code VARCHAR(10) NOT NULL,
        otp_expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE family_members ADD COLUMN IF NOT EXISTS vaccine_hidden_diseases TEXT[] NOT NULL DEFAULT '{}';

      CREATE TABLE IF NOT EXISTS families (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        name VARCHAR(100) NOT NULL,
        invite_code VARCHAR(20) UNIQUE NOT NULL,
        created_by UUID REFERENCES users(id) ON DELETE RESTRICT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS family_members (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        family_id UUID REFERENCES families(id) ON DELETE CASCADE,
        user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        display_name VARCHAR(100) NOT NULL,
        role VARCHAR(20) NOT NULL,
        is_dependent BOOLEAN DEFAULT FALSE,
        managed_by UUID REFERENCES users(id) ON DELETE SET NULL,
        relationship VARCHAR(50),
        date_of_birth DATE,
        joined_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      ALTER TABLE family_members ADD COLUMN IF NOT EXISTS date_of_birth DATE;
      ALTER TABLE family_members ADD COLUMN IF NOT EXISTS manager_ids UUID[] DEFAULT '{}';

      CREATE TABLE IF NOT EXISTS vital_signs (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        family_member_id UUID NOT NULL REFERENCES family_members(id) ON DELETE CASCADE,
        recorded_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        systolic_bp INT,
        diastolic_bp INT,
        blood_glucose NUMERIC(5,2),
        glucose_state VARCHAR(20),
        heart_rate INT,
        temperature NUMERIC(4,1),
        height NUMERIC(5,2),
        weight NUMERIC(5,2),
        bmi NUMERIC(4,2),
        warning_level VARCHAR(10) DEFAULT 'normal',
        notes TEXT,
        measured_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS medical_records (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        family_member_id UUID NOT NULL REFERENCES family_members(id) ON DELETE CASCADE,
        recorded_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        medical_facility VARCHAR(255) NOT NULL,
        record_type VARCHAR(20) NOT NULL,
        reason_for_visit TEXT NOT NULL,
        preliminary_diagnosis TEXT,
        doctor_conclusion TEXT,
        document_image_url TEXT,
        examination_date DATE NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS prescriptions (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        medical_record_id UUID NOT NULL REFERENCES medical_records(id) ON DELETE CASCADE,
        prescription_name VARCHAR(150),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS medications (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        prescription_id UUID NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
        name VARCHAR(150) NOT NULL,
        dosage VARCHAR(50) NOT NULL,
        frequency VARCHAR(100) NOT NULL,
        timing JSONB NOT NULL,
        instructions VARCHAR(50),
        total_quantity VARCHAR(100),
        usage_instructions TEXT,
        start_date DATE NOT NULL,
        end_date DATE
      );
      -- Đơn thuốc lưu theo 3 trường: tên thuốc, tổng số lượng, cách dùng
      ALTER TABLE medications ADD COLUMN IF NOT EXISTS total_quantity VARCHAR(100);
      ALTER TABLE medications ADD COLUMN IF NOT EXISTS usage_instructions TEXT;

      CREATE TABLE IF NOT EXISTS reminders (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        family_member_id UUID NOT NULL REFERENCES family_members(id) ON DELETE CASCADE,
        created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        reminder_type VARCHAR(30) NOT NULL,
        title VARCHAR(200) NOT NULL,
        notes TEXT,
        frequency_type VARCHAR(20) NOT NULL,
        reminder_times TIME[] NOT NULL,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS reminder_logs (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        reminder_id UUID NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
        scheduled_time TIMESTAMP WITH TIME ZONE NOT NULL,
        status VARCHAR(20) DEFAULT 'pending',
        action_time TIMESTAMP WITH TIME ZONE
      );

      CREATE TABLE IF NOT EXISTS medical_expenses (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        medical_record_id UUID REFERENCES medical_records(id) ON DELETE SET NULL,
        family_member_id UUID NOT NULL REFERENCES family_members(id) ON DELETE CASCADE,
        consultation_fee NUMERIC(12,2) DEFAULT 0,
        lab_test_fee NUMERIC(12,2) DEFAULT 0,
        medicine_fee NUMERIC(12,2) DEFAULT 0,
        insurance_covered NUMERIC(12,2) DEFAULT 0,
        total_amount NUMERIC(12,2) NOT NULL,
        expense_date DATE NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_conversations (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role VARCHAR(10),
        content TEXT NOT NULL,
        intent VARCHAR(50),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_ai_conversations_user_time ON ai_conversations(user_id, created_at DESC);
      -- Dữ liệu cũ: câu hỏi & trả lời từng ghi cùng thời điểm → dời câu trả lời thêm 1 ms để sắp xếp đúng thứ tự
      UPDATE ai_conversations a SET created_at = a.created_at + INTERVAL '1 millisecond'
      WHERE a.role <> 'user' AND EXISTS (
        SELECT 1 FROM ai_conversations u
        WHERE u.user_id = a.user_id AND u.role = 'user' AND u.created_at = a.created_at
      );

      ALTER TABLE medical_expenses ADD COLUMN IF NOT EXISTS category VARCHAR(100) DEFAULT 'Khám bệnh';
      ALTER TABLE medical_expenses ADD COLUMN IF NOT EXISTS notes TEXT;
      ALTER TABLE medical_expenses ADD COLUMN IF NOT EXISTS receipt_url TEXT;
      ALTER TABLE medical_expenses ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
      ALTER TABLE vital_signs DROP COLUMN IF EXISTS temp_location;

      ALTER TABLE medical_records ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
      ALTER TABLE medical_records ALTER COLUMN record_type TYPE VARCHAR(100);
      -- Trường bệnh án theo giấy tờ y tế Việt Nam (phiếu khám, xét nghiệm, giấy ra viện, phiếu tiêm)
      ALTER TABLE medical_records ADD COLUMN IF NOT EXISTS department VARCHAR(150);
      ALTER TABLE medical_records ADD COLUMN IF NOT EXISTS doctor_name VARCHAR(150);
      ALTER TABLE medical_records ADD COLUMN IF NOT EXISTS icd_code VARCHAR(20);
      ALTER TABLE medical_records ADD COLUMN IF NOT EXISTS follow_up_date DATE;
      ALTER TABLE medical_records ADD COLUMN IF NOT EXISTS admission_date DATE;
      ALTER TABLE medical_records ADD COLUMN IF NOT EXISTS discharge_date DATE;
      ALTER TABLE medical_records ADD COLUMN IF NOT EXISTS details JSONB;
      CREATE TABLE IF NOT EXISTS lab_results (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        medical_record_id UUID NOT NULL REFERENCES medical_records(id) ON DELETE CASCADE,
        test_name VARCHAR(150) NOT NULL,
        result_value VARCHAR(50) NOT NULL,
        unit VARCHAR(30),
        reference_range VARCHAR(80),
        flag VARCHAR(10),
        sort_order INT DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_lab_results_record ON lab_results(medical_record_id);
      ALTER TABLE reminders ALTER COLUMN reminder_type TYPE VARCHAR(100);
      ALTER TABLE reminders ADD COLUMN IF NOT EXISTS start_date DATE;
      ALTER TABLE reminders ADD COLUMN IF NOT EXISTS end_date DATE;
      ALTER TABLE reminders ADD COLUMN IF NOT EXISTS custom_days INTEGER[];
      ALTER TABLE reminders ADD COLUMN IF NOT EXISTS medical_record_id UUID REFERENCES medical_records(id) ON DELETE CASCADE;
      ALTER TABLE reminders DROP CONSTRAINT IF EXISTS reminders_frequency_type_check;
      ALTER TABLE reminders DROP CONSTRAINT IF EXISTS reminders_reminder_type_check;

      -- Bảng Quản lý Lộ trình Đợt điều trị thuốc (Prescription Roadmap)
      CREATE TABLE IF NOT EXISTS treatment_roadmaps (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        family_member_id UUID NOT NULL REFERENCES family_members(id) ON DELETE CASCADE,
        created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        title VARCHAR(200) NOT NULL,
        diagnosis TEXT,
        start_date DATE NOT NULL,
        end_date DATE NOT NULL,
        cycle_days_on INT DEFAULT 0,
        cycle_days_off INT DEFAULT 0,
        status VARCHAR(20) DEFAULT 'active',
        notes TEXT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS treatment_medications (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        roadmap_id UUID NOT NULL REFERENCES treatment_roadmaps(id) ON DELETE CASCADE,
        name VARCHAR(150) NOT NULL,
        dosage VARCHAR(50) NOT NULL,
        timing JSONB NOT NULL,
        instructions VARCHAR(50) NOT NULL DEFAULT 'after_meal',
        advance_alert_minutes INT DEFAULT 15,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS treatment_dose_logs (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        roadmap_id UUID NOT NULL REFERENCES treatment_roadmaps(id) ON DELETE CASCADE,
        medication_id UUID REFERENCES treatment_medications(id) ON DELETE SET NULL,
        log_date DATE NOT NULL,
        time_slot VARCHAR(20) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'taken',
        logged_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      -- Bảng Quản lý Lộ trình Tiêm chủng Chuẩn Y Tế (Vaccine Schedule)
      CREATE TABLE IF NOT EXISTS vaccine_schedules (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        family_member_id UUID NOT NULL REFERENCES family_members(id) ON DELETE CASCADE,
        vaccine_name VARCHAR(150) NOT NULL,
        disease_prevented VARCHAR(255) NOT NULL,
        dose_order INT NOT NULL DEFAULT 1,
        dose_name VARCHAR(100) NOT NULL,
        target_age_months INT,
        target_age_group VARCHAR(50),
        scheduled_date DATE,
        status VARCHAR(20) DEFAULT 'upcoming',
        administered_date DATE,
        administered_location VARCHAR(200),
        batch_number VARCHAR(50),
        notes TEXT,
        advance_alert_days INT DEFAULT 1,
        recurrence_months INT,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      ALTER TABLE vaccine_schedules ALTER COLUMN scheduled_date DROP NOT NULL;
      ALTER TABLE vaccine_schedules ADD COLUMN IF NOT EXISTS medical_record_id UUID REFERENCES medical_records(id) ON DELETE SET NULL;

      -- Xóa ngày khuyến nghị cho các bệnh không có độ tuổi tiêm cố định (tiêm theo chỉ định / sau phơi nhiễm như Bệnh dại, Tả, Thương hàn)
      UPDATE vaccine_schedules
      SET scheduled_date = NULL
      WHERE (
        LOWER(disease_prevented) LIKE '%dại%'
        OR LOWER(vaccine_name) LIKE '%dại%'
        OR LOWER(disease_prevented) LIKE '%thương hàn%'
        OR LOWER(vaccine_name) LIKE '%thương hàn%'
        OR LOWER(disease_prevented) LIKE '%bệnh tả%'
        OR LOWER(vaccine_name) LIKE '%tả%'
        OR LOWER(target_age_group) LIKE '%phơi nhiễm%'
        OR LOWER(target_age_group) LIKE '%chỉ định%'
      ) AND (status != 'completed' AND status != 'skipped');

      CREATE TABLE IF NOT EXISTS vaccine_disease_info (
        disease_key VARCHAR(160) PRIMARY KEY,
        summary TEXT NOT NULL,
        transmission TEXT NOT NULL,
        concern TEXT NOT NULL,
        causative_agent TEXT,
        recommended_age TEXT,
        vaccine_schedule_detail TEXT,
        source_url TEXT,
        strain_details TEXT,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE vaccine_disease_info ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
      ALTER TABLE vaccine_disease_info ADD COLUMN IF NOT EXISTS causative_agent TEXT;
      ALTER TABLE vaccine_disease_info ADD COLUMN IF NOT EXISTS recommended_age TEXT;
      ALTER TABLE vaccine_disease_info ADD COLUMN IF NOT EXISTS vaccine_schedule_detail TEXT;
      ALTER TABLE vaccine_disease_info ADD COLUMN IF NOT EXISTS source_url TEXT;
      ALTER TABLE vaccine_disease_info ADD COLUMN IF NOT EXISTS strain_details TEXT;

      -- Lịch chuẩn dùng chung; không lưu trạng thái tiêm của từng trẻ trong bảng này.
      CREATE TABLE IF NOT EXISTS vaccine_schedule_catalog (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        template_key TEXT NOT NULL UNIQUE,
        plan_key TEXT NOT NULL,
        disease_name VARCHAR(255) NOT NULL,
        disease_keys TEXT[] NOT NULL DEFAULT '{}',
        vaccine_label VARCHAR(200) NOT NULL,
        dose_order INT NOT NULL,
        dose_count INT NOT NULL,
        dose_name VARCHAR(150) NOT NULL,
        target_age_months INT NOT NULL DEFAULT 0,
        target_age_days INT NOT NULL DEFAULT 0,
        target_age_group VARCHAR(120) NOT NULL,
        route VARCHAR(30) NOT NULL DEFAULT 'injection',
        advance_alert_days INT NOT NULL DEFAULT 1,
        recurrence_months INT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        is_deprecated BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE vaccine_schedule_catalog ADD COLUMN IF NOT EXISTS is_deprecated BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE vaccine_schedule_catalog DROP CONSTRAINT IF EXISTS vaccine_schedule_catalog_plan_key_dose_order_target_age_gro_key;
      CREATE TABLE IF NOT EXISTS vaccine_schedule_catalog_diseases (
        template_id UUID NOT NULL REFERENCES vaccine_schedule_catalog(id) ON DELETE CASCADE,
        disease_key VARCHAR(160) NOT NULL REFERENCES vaccine_disease_info(disease_key) ON DELETE CASCADE,
        PRIMARY KEY (template_id, disease_key)
      );
      ALTER TABLE vaccine_schedules ADD COLUMN IF NOT EXISTS catalog_template_id UUID REFERENCES vaccine_schedule_catalog(id) ON DELETE SET NULL;

      ALTER TABLE vaccine_schedules ADD COLUMN IF NOT EXISTS recurrence_months INT;
      -- Chuẩn hóa tên lịch cũ thành loại bệnh; giữ nguyên hồ sơ tiêm tùy chỉnh.
      UPDATE vaccine_schedules SET vaccine_name = disease_prevented
      WHERE target_age_group IS DISTINCT FROM 'Tùy chỉnh' AND vaccine_name IS DISTINCT FROM disease_prevented;

      ALTER TABLE vital_signs ADD COLUMN IF NOT EXISTS spo2 INT;
      ALTER TABLE vital_signs ADD COLUMN IF NOT EXISTS custom_vital_name VARCHAR(150);
      ALTER TABLE vital_signs ADD COLUMN IF NOT EXISTS custom_vital_value VARCHAR(100);
      ALTER TABLE family_members ALTER COLUMN role TYPE VARCHAR(50);
      ALTER TABLE family_members ALTER COLUMN relationship TYPE VARCHAR(50);
      -- Chuẩn hóa tên vai trò hiển thị; giữ role kỹ thuật owner/deputy/member không đổi.
      UPDATE family_members
      SET relationship = regexp_replace(
        regexp_replace(relationship, 'Chủ hộ', 'Trưởng nhóm', 'gi'),
        'Phó chủ hộ|Phó chủ', 'Phó nhóm', 'gi'
      )
      WHERE relationship ILIKE '%Chủ hộ%'
         OR relationship ILIKE '%Phó chủ hộ%'
         OR relationship ILIKE '%Phó chủ%';

      -- Cho phép family_id = NULL khi người dùng chưa tham gia nhóm hoặc rời nhóm để bảo toàn 100% dữ liệu cá nhân
      ALTER TABLE family_members ALTER COLUMN family_id DROP NOT NULL;

      CREATE UNIQUE INDEX IF NOT EXISTS uq_family_members_family_user
        ON family_members (family_id, user_id);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_reminder_logs_occurrence
        ON reminder_logs (reminder_id, scheduled_time);
      CREATE UNIQUE INDEX IF NOT EXISTS uq_treatment_dose_logs_occurrence
        ON treatment_dose_logs (roadmap_id, medication_id, log_date, time_slot) NULLS NOT DISTINCT;

      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_users_date_of_birth') THEN
          ALTER TABLE users ADD CONSTRAINT chk_users_date_of_birth
            CHECK (date_of_birth IS NULL OR date_of_birth >= DATE '1900-01-01');
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_family_members_date_of_birth') THEN
          ALTER TABLE family_members ADD CONSTRAINT chk_family_members_date_of_birth
            CHECK (date_of_birth IS NULL OR date_of_birth >= DATE '1900-01-01');
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vital_sign_ranges') THEN
          ALTER TABLE vital_signs ADD CONSTRAINT chk_vital_sign_ranges CHECK (
            (systolic_bp IS NULL OR systolic_bp BETWEEN 40 AND 300) AND
            (diastolic_bp IS NULL OR diastolic_bp BETWEEN 20 AND 200) AND
            (heart_rate IS NULL OR heart_rate BETWEEN 20 AND 300) AND
            (temperature IS NULL OR temperature BETWEEN 25 AND 45) AND
            (spo2 IS NULL OR spo2 BETWEEN 0 AND 100) AND
            (height IS NULL OR height BETWEEN 30 AND 300) AND
            (weight IS NULL OR weight BETWEEN 0.5 AND 500) AND
            (bmi IS NULL OR bmi BETWEEN 5 AND 100) AND
            warning_level IN ('normal', 'warning', 'danger')
          );
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_medications_date_range') THEN
          ALTER TABLE medications ADD CONSTRAINT chk_medications_date_range
            CHECK (end_date IS NULL OR end_date >= start_date);
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_reminders_schedule') THEN
          ALTER TABLE reminders ADD CONSTRAINT chk_reminders_schedule CHECK (
            reminder_type IN ('medication', 'lab_test', 'appointment', 'checkup', 'vital_check', 'vaccination', 'buy_medicine', 'other') AND
            frequency_type IN ('none', 'daily', 'weekly', 'monthly', 'custom') AND
            cardinality(reminder_times) > 0 AND
            (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
          );
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_reminder_logs_status') THEN
          ALTER TABLE reminder_logs ADD CONSTRAINT chk_reminder_logs_status
            CHECK (status IN ('pending', 'completed', 'skipped'));
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_treatment_roadmaps') THEN
          ALTER TABLE treatment_roadmaps ADD CONSTRAINT chk_treatment_roadmaps CHECK (
            end_date >= start_date AND cycle_days_on >= 0 AND cycle_days_off >= 0 AND
            status IN ('active', 'completed', 'paused', 'cancelled')
          );
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_treatment_dose_logs_status') THEN
          ALTER TABLE treatment_dose_logs ADD CONSTRAINT chk_treatment_dose_logs_status
            CHECK (status IN ('taken', 'skipped'));
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_medical_expenses_amounts') THEN
          ALTER TABLE medical_expenses ADD CONSTRAINT chk_medical_expenses_amounts
            CHECK (consultation_fee >= 0 AND lab_test_fee >= 0 AND medicine_fee >= 0 AND insurance_covered >= 0 AND total_amount >= 0);
        END IF;
        ALTER TABLE vaccine_schedules DROP CONSTRAINT IF EXISTS chk_vaccine_schedules;
        ALTER TABLE vaccine_schedules ADD CONSTRAINT chk_vaccine_schedules CHECK (
          dose_order >= 1 AND
          (target_age_months IS NULL OR target_age_months >= 0) AND
          advance_alert_days >= 0 AND
          (recurrence_months IS NULL OR recurrence_months >= 0) AND
          status IN ('upcoming', 'overdue', 'scheduled', 'completed', 'booster', 'skipped')
        );
      END $$;
      CREATE INDEX IF NOT EXISTS idx_vaccine_schedules_member ON vaccine_schedules(family_member_id);
      CREATE INDEX IF NOT EXISTS idx_vaccine_schedules_status ON vaccine_schedules(status);
      CREATE INDEX IF NOT EXISTS idx_family_members_family ON family_members(family_id);
      CREATE INDEX IF NOT EXISTS idx_family_members_user ON family_members(user_id);
      CREATE INDEX IF NOT EXISTS idx_family_members_managed ON family_members(managed_by);
      DELETE FROM users WHERE email = 'admin@familyhealth.vn';    `);
    for (const [diseaseKey, info] of Object.entries(vaccineDiseaseInfoSeed)) {
      await pool.query(
        `INSERT INTO vaccine_disease_info
         (disease_key, summary, transmission, concern, causative_agent, recommended_age, vaccine_schedule_detail, source_url, strain_details)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (disease_key) DO UPDATE SET
           causative_agent = COALESCE(vaccine_disease_info.causative_agent, EXCLUDED.causative_agent),
           recommended_age = COALESCE(vaccine_disease_info.recommended_age, EXCLUDED.recommended_age),
           vaccine_schedule_detail = COALESCE(vaccine_disease_info.vaccine_schedule_detail, EXCLUDED.vaccine_schedule_detail),
           source_url = COALESCE(vaccine_disease_info.source_url, EXCLUDED.source_url),
           strain_details = COALESCE(vaccine_disease_info.strain_details, EXCLUDED.strain_details)`,
        [diseaseKey, info.summary, info.transmission, info.concern, info.causative_agent, info.recommended_age, info.vaccine_schedule_detail, info.source_url, info.strain_details || null]
      );
    }
    const catalogSeed = buildVaccineScheduleCatalogSeed();
    for (const template of catalogSeed) {
      const route = /uống/i.test(template.name) || /uống/i.test(template.doseName) ? 'oral' : 'injection';
      await pool.query(
        `INSERT INTO vaccine_schedule_catalog
         (template_key, plan_key, disease_name, disease_keys, vaccine_label, dose_order, dose_count, dose_name,
          target_age_months, target_age_days, target_age_group, route, advance_alert_days, recurrence_months, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         ON CONFLICT (template_key) DO NOTHING`,
        [template.templateKey, template.planKey, template.disease, template.diseaseKeys, template.disease,
          template.doseOrder, template.doseCount, template.doseName, template.ageMonths, template.ageDays || 0,
          template.ageGroup, route, template.advanceAlertDays, template.recurrenceMonths || null, template.isActive !== false]
      );
      const catalogId = await pool.query('SELECT id FROM vaccine_schedule_catalog WHERE template_key = $1', [template.templateKey]);
      for (const diseaseKey of template.diseaseKeys) {
        await pool.query(
          'INSERT INTO vaccine_schedule_catalog_diseases (template_id, disease_key) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [catalogId.rows[0].id, diseaseKey]
        );
      }
    }
    await pool.query(
      `UPDATE vaccine_schedule_catalog SET is_active = FALSE, is_deprecated = TRUE, updated_at = CURRENT_TIMESTAMP
       WHERE template_key = ANY($1::text[]) AND NOT (template_key = ANY($2::text[]))`,
      [catalogSeed.map((template) => template.legacyTemplateKey), catalogSeed.map((template) => template.templateKey)]
    );
    // Gắn các lịch cũ vào danh mục khi khớp chính xác; không sửa trạng thái/ngày tiêm.
    await pool.query(
      `WITH unique_matches AS (
         SELECT s.id AS schedule_id, MIN(c.id::text)::uuid AS template_id
         FROM vaccine_schedules s
         JOIN vaccine_schedule_catalog c
           ON s.disease_prevented = c.disease_name
          AND s.dose_order = c.dose_order
          AND s.target_age_months IS NOT DISTINCT FROM c.target_age_months
         AND s.target_age_group = c.target_age_group
          AND c.is_deprecated = FALSE
         WHERE s.catalog_template_id IS NULL
         GROUP BY s.id HAVING COUNT(*) = 1
       )
       UPDATE vaccine_schedules s SET catalog_template_id = m.template_id
       FROM unique_matches m WHERE s.id = m.schedule_id`
    );
    console.log('✅ [PostgreSQL Schema]: Khởi tạo các bảng cơ sở dữ liệu PostgreSQL thành công.');
  } catch (err) {
    console.warn('Lỗi khởi tạo schema PostgreSQL:', (err as Error).message);
  }
};

let reconnectTimeout: NodeJS.Timeout | null = null;

export const connectWithRetry = () => {
  pool.connect((err, client, done) => {
    if (err) {
      const pgError = err as NodeJS.ErrnoException;
      isPgConnected = false;
      console.error(
        `❌ [PostgreSQL ERROR]: Không thể kết nối tới Cloud PostgreSQL Database (mã: ${pgError.code || 'không rõ'}, lý do: ${pgError.message}).`,
      );
      console.error('🚨 HỆ THỐNG ĐÃ TẮT CHẾ ĐỘ ÂM THẦM LƯU TẠM VÀO RAM ĐỂ BẢO VỆ DỮ LIỆU CỦA BẠN KHÔNG BỊ MẤT KHI RESTART/PULL CODE.');
      console.error('🔄 Đang tự động kết nối lại Cloud Database sau 5 giây...');
      if (done) done();
      if (!reconnectTimeout) {
        reconnectTimeout = setTimeout(() => {
          reconnectTimeout = null;
          connectWithRetry();
        }, 5000);
      }
    } else {
      isPgConnected = true;
      if (reconnectTimeout) {
        clearTimeout(reconnectTimeout);
        reconnectTimeout = null;
      }
      console.log('✅ [PostgreSQL]: ĐÃ KẾT NỐI THÀNH CÔNG VỚI CLOUD POSTGRESQL DATABASE (Railway).');
      console.log('Mọi dữ liệu sẽ được lưu trữ trên Cloud!');
      if (done) done();
      initDbSchema();
    }
  });
};

connectWithRetry();

export const isDatabaseConnected = (): boolean => isPgConnected;

// Kho lưu trữ In-Memory Fallback với dữ liệu mẫu hoàn chỉnh 3 thế hệ (6 thành viên)
const DEFAULT_DAD_ID = 'user-dad-001';
const DEFAULT_FAMILY_ID = 'fam-3gen-001';

const inMemoryStore = {
  users: [
    {
      id: DEFAULT_DAD_ID,
      full_name: 'Đào Trọng Khương',
      email: 'ba.khuong@familyhealth.vn',
      phone: '0903123456',
      password_hash: '$2b$10$xB.2VUDD6miKd/R1Tx5aHOUvoZoZgg3iy5rwL4wjqSrD3WqJs4aES', // 123456
      date_of_birth: '1980-05-12',
      gender: 'male',
      blood_type: 'A+',
      height: 172,
      weight: 74,
      allergies: 'Không có',
      underlying_conditions: 'Rối loạn lipid máu, Tăng acid uric máu (nguy cơ Gout)',
      is_verified: true,
      created_at: new Date().toISOString(),
    },
    {
      id: 'user-mom-001',
      full_name: 'Hoàng Thanh Tâm',
      email: 'me.tam@familyhealth.vn',
      phone: '0903123457',
      password_hash: '$2b$10$xB.2VUDD6miKd/R1Tx5aHOUvoZoZgg3iy5rwL4wjqSrD3WqJs4aES', // 123456
      date_of_birth: '1983-11-28',
      gender: 'female',
      blood_type: 'O+',
      height: 161,
      weight: 53,
      allergies: 'Dị ứng thuốc kháng sinh Penicillin',
      underlying_conditions: 'Viêm dạ dày Hp(-), Thiếu máu thiếu sắt nhẹ',
      is_verified: true,
      created_at: new Date().toISOString(),
    },
    {
      id: 'user-duy-001',
      full_name: 'Đào Trọng Duy',
      email: 'trongduysv7@gmail.com',
      phone: '0987654321',
      password_hash: '$2b$10$QXV1YBuTA6DPiNOcyX4qlukOVqR2wvyZYDFq/2HqA33M3PU3q.UGq', // Password123!
      date_of_birth: '2004-02-25',
      gender: 'male',
      blood_type: 'O+',
      height: 176,
      weight: 66,
      allergies: 'Dị ứng thời tiết lạnh, bụi phấn hoa',
      underlying_conditions: 'Viêm mũi dị ứng mạn tính',
      is_verified: true,
      created_at: new Date().toISOString(),
    },
    // Aliases cho kịch bản kiểm thử cũ
    {
      id: 'user-alias-cuong',
      full_name: 'Đào Trọng Khương (Bố Cường)',
      email: 'bo.cuong@familyhealth.vn',
      phone: '0912345678',
      password_hash: '$2b$10$xB.2VUDD6miKd/R1Tx5aHOUvoZoZgg3iy5rwL4wjqSrD3WqJs4aES', // 123456
      date_of_birth: '1980-05-12',
      gender: 'male',
      blood_type: 'A+',
      height: 172,
      weight: 74,
      allergies: 'Không có',
      underlying_conditions: 'Sức khỏe tốt',
      is_verified: true,
      created_at: new Date().toISOString(),
    },
    {
      id: 'user-alias-dung',
      full_name: 'Hoàng Thanh Tâm (Mẹ Dung)',
      email: 'me.dung@familyhealth.vn',
      phone: '0912345679',
      password_hash: '$2b$10$xB.2VUDD6miKd/R1Tx5aHOUvoZoZgg3iy5rwL4wjqSrD3WqJs4aES', // 123456
      date_of_birth: '1983-11-28',
      gender: 'female',
      blood_type: 'O+',
      height: 161,
      weight: 53,
      allergies: 'Không có',
      underlying_conditions: 'Khỏe mạnh',
      is_verified: true,
      created_at: new Date().toISOString(),
    },
    {
      id: 'user-demo-001',
      full_name: 'Trần Văn Bố (Demo)',
      email: 'demo@familyhealth.vn',
      phone: '0901234567',
      password_hash: '$2b$10$xB.2VUDD6miKd/R1Tx5aHOUvoZoZgg3iy5rwL4wjqSrD3WqJs4aES', // 123456
      date_of_birth: '1980-05-12',
      gender: 'male',
      blood_type: 'A+',
      height: 172,
      weight: 74,
      allergies: 'Không có',
      underlying_conditions: 'Sức khỏe tốt',
      is_verified: true,
      created_at: new Date().toISOString(),
    },
  ] as any[],
  families: [
    {
      id: DEFAULT_FAMILY_ID,
      name: 'Tổ Ấm 3 Thế Hệ (Tuân - Len - Khương - Tâm)',
      invite_code: 'FH8888',
      created_by: DEFAULT_DAD_ID,
      created_at: new Date().toISOString(),
    },
  ] as any[],
  familyMembers: [
    {
      id: 'mem-dad',
      family_id: DEFAULT_FAMILY_ID,
      user_id: DEFAULT_DAD_ID,
      display_name: 'Đào Trọng Khương (Ba - Trưởng nhóm)',
      role: 'owner',
      is_dependent: false,
      managed_by: null,
      relationship: 'Ba (Trưởng nhóm)',
      date_of_birth: '1980-05-12',
      joined_at: new Date().toISOString(),
    },
    {
      id: 'mem-mom',
      family_id: DEFAULT_FAMILY_ID,
      user_id: 'user-mom-001',
      display_name: 'Hoàng Thanh Tâm (Mẹ - Phó nhóm)',
      role: 'deputy',
      is_dependent: false,
      managed_by: DEFAULT_DAD_ID,
      relationship: 'Mẹ (Phó nhóm)',
      date_of_birth: '1983-11-28',
      joined_at: new Date().toISOString(),
    },
    {
      id: 'mem-grandpa',
      family_id: DEFAULT_FAMILY_ID,
      user_id: null,
      display_name: 'Hoàng Văn Tuân (Ông ngoại - 72 tuổi)',
      role: 'member',
      is_dependent: true,
      managed_by: DEFAULT_DAD_ID,
      relationship: 'Ông (ngoại)',
      date_of_birth: '1954-08-15',
      joined_at: new Date().toISOString(),
    },
    {
      id: 'mem-grandma',
      family_id: DEFAULT_FAMILY_ID,
      user_id: null,
      display_name: 'Nguyễn Thị Len (Bà ngoại - 69 tuổi)',
      role: 'member',
      is_dependent: true,
      managed_by: DEFAULT_DAD_ID,
      relationship: 'Bà (ngoại)',
      date_of_birth: '1957-03-20',
      joined_at: new Date().toISOString(),
    },
    {
      id: 'mem-son',
      family_id: DEFAULT_FAMILY_ID,
      user_id: 'user-duy-001',
      display_name: 'Đào Trọng Duy (Con trai - 22 tuổi)',
      role: 'member',
      is_dependent: false,
      managed_by: DEFAULT_DAD_ID,
      relationship: 'Con trai',
      date_of_birth: '2004-02-25',
      joined_at: new Date().toISOString(),
    },
    {
      id: 'mem-daughter',
      family_id: DEFAULT_FAMILY_ID,
      user_id: null,
      display_name: 'Đào Quỳnh Anh (Con gái - 16 tuổi)',
      role: 'member',
      is_dependent: true,
      managed_by: DEFAULT_DAD_ID,
      relationship: 'Con gái',
      date_of_birth: '2010-09-18',
      joined_at: new Date().toISOString(),
    },
  ] as any[],
  vitalSigns: [
    // 1. Ông ngoại Hoàng Văn Tuân (Tăng huyết áp, ĐTĐ Type 2 - Chuỗi 12 tháng)
    {
      id: 'vit-grandpa-1',
      family_member_id: 'mem-grandpa',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 135,
      diastolic_bp: 84,
      blood_glucose: 6.2,
      glucose_state: 'fasting',
      heart_rate: 74,
      temperature: 36.7,
      height: 165,
      weight: 62.0,
      bmi: 22.77,
      warning_level: 'normal',
      notes: 'Đo sau uống thuốc sáng 1 giờ, chỉ số ổn định',
      measured_at: new Date(Date.now() - 3600000).toISOString(),
    },
    {
      id: 'vit-grandpa-2',
      family_member_id: 'mem-grandpa',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 142,
      diastolic_bp: 88,
      blood_glucose: 6.8,
      glucose_state: 'postprandial',
      heart_rate: 76,
      temperature: 36.6,
      height: 165,
      weight: 62.1,
      bmi: 22.81,
      warning_level: 'warning',
      notes: 'Huyết áp hơi tăng nhẹ sau khi đi bộ tập thể dục',
      measured_at: new Date(Date.now() - 3 * 86400000).toISOString(),
    },
    {
      id: 'vit-grandpa-3',
      family_member_id: 'mem-grandpa',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 168,
      diastolic_bp: 102,
      blood_glucose: 9.8,
      glucose_state: 'fasting',
      heart_rate: 88,
      temperature: 36.9,
      height: 165,
      weight: 62.3,
      bmi: 22.88,
      warning_level: 'danger',
      notes: 'Huyết áp tăng vọt kèm chóng mặt, đã uống thêm thuốc hạ áp khẩn và nghỉ ngơi',
      measured_at: new Date(Date.now() - 7 * 86400000).toISOString(),
    },
    {
      id: 'vit-grandpa-4',
      family_member_id: 'mem-grandpa',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 130,
      diastolic_bp: 82,
      blood_glucose: 6.0,
      glucose_state: 'fasting',
      heart_rate: 72,
      temperature: 36.6,
      height: 165,
      weight: 62.0,
      bmi: 22.77,
      warning_level: 'normal',
      notes: 'Huyết áp và nhịp tim ổn định',
      measured_at: new Date(Date.now() - 14 * 86400000).toISOString(),
    },
    {
      id: 'vit-grandpa-5',
      family_member_id: 'mem-grandpa',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 138,
      diastolic_bp: 86,
      blood_glucose: 6.5,
      glucose_state: 'fasting',
      heart_rate: 75,
      temperature: 36.6,
      height: 165,
      weight: 62.2,
      bmi: 22.85,
      warning_level: 'normal',
      notes: 'Đo định kỳ tháng trước',
      measured_at: new Date(Date.now() - 30 * 86400000).toISOString(),
    },
    {
      id: 'vit-grandpa-6',
      family_member_id: 'mem-grandpa',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 140,
      diastolic_bp: 88,
      blood_glucose: 7.1,
      glucose_state: 'fasting',
      heart_rate: 76,
      temperature: 36.7,
      height: 165,
      weight: 62.4,
      bmi: 22.92,
      warning_level: 'warning',
      notes: 'Tái khám định kỳ 2 tháng trước tại BV Tim Tâm Đức',
      measured_at: new Date(Date.now() - 60 * 86400000).toISOString(),
    },
    {
      id: 'vit-grandpa-7',
      family_member_id: 'mem-grandpa',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 132,
      diastolic_bp: 84,
      blood_glucose: 6.3,
      glucose_state: 'fasting',
      heart_rate: 72,
      temperature: 36.6,
      height: 165,
      weight: 62.1,
      bmi: 22.81,
      warning_level: 'normal',
      notes: 'Chỉ số đo sáng 3 tháng trước',
      measured_at: new Date(Date.now() - 90 * 86400000).toISOString(),
    },
    {
      id: 'vit-grandpa-8',
      family_member_id: 'mem-grandpa',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 165,
      diastolic_bp: 98,
      blood_glucose: 8.9,
      glucose_state: 'fasting',
      heart_rate: 84,
      temperature: 36.8,
      height: 165,
      weight: 62.5,
      bmi: 22.96,
      warning_level: 'warning',
      notes: 'Thời tiết lạnh, huyết áp tăng nhẹ lúc nửa đêm',
      measured_at: new Date(Date.now() - 120 * 86400000).toISOString(),
    },
    {
      id: 'vit-grandpa-9',
      family_member_id: 'mem-grandpa',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 134,
      diastolic_bp: 85,
      blood_glucose: 6.4,
      glucose_state: 'fasting',
      heart_rate: 74,
      temperature: 36.6,
      height: 165,
      weight: 62.2,
      bmi: 22.85,
      warning_level: 'normal',
      notes: 'Đo định kỳ 6 tháng trước',
      measured_at: new Date(Date.now() - 180 * 86400000).toISOString(),
    },
    {
      id: 'vit-grandpa-10',
      family_member_id: 'mem-grandpa',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 135,
      diastolic_bp: 85,
      blood_glucose: 6.5,
      glucose_state: 'fasting',
      heart_rate: 74,
      temperature: 36.6,
      height: 165,
      weight: 62.0,
      bmi: 22.77,
      warning_level: 'normal',
      notes: 'Đợt đo đầu tiên năm ngoái tại BV Thống Nhất',
      measured_at: new Date(Date.now() - 360 * 86400000).toISOString(),
    },

    // 2. Bà ngoại Nguyễn Thị Len (Loãng xương, Thoái hóa khớp gối - Chuỗi 12 tháng)
    {
      id: 'vit-grandma-1',
      family_member_id: 'mem-grandma',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 125,
      diastolic_bp: 80,
      blood_glucose: 5.4,
      glucose_state: 'fasting',
      heart_rate: 72,
      temperature: 36.6,
      height: 155,
      weight: 54.5,
      bmi: 22.68,
      warning_level: 'normal',
      notes: 'Huyết áp tốt, khớp gối bớt sưng sau vật lý trị liệu',
      measured_at: new Date(Date.now() - 2 * 3600000).toISOString(),
    },
    {
      id: 'vit-grandma-2',
      family_member_id: 'mem-grandma',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 135,
      diastolic_bp: 85,
      blood_glucose: 5.6,
      glucose_state: 'fasting',
      heart_rate: 76,
      temperature: 36.6,
      height: 155,
      weight: 55.0,
      bmi: 22.89,
      warning_level: 'normal',
      notes: 'Kiểm tra định kỳ 1 tháng trước',
      measured_at: new Date(Date.now() - 30 * 86400000).toISOString(),
    },
    {
      id: 'vit-grandma-3',
      family_member_id: 'mem-grandma',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 140,
      diastolic_bp: 88,
      blood_glucose: 5.8,
      glucose_state: 'fasting',
      heart_rate: 78,
      temperature: 36.7,
      height: 155,
      weight: 55.2,
      bmi: 22.98,
      warning_level: 'warning',
      notes: 'Đau khớp gối khi trở trời, huyết áp hơi dao động',
      measured_at: new Date(Date.now() - 90 * 86400000).toISOString(),
    },
    {
      id: 'vit-grandma-4',
      family_member_id: 'mem-grandma',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 128,
      diastolic_bp: 82,
      blood_glucose: 5.5,
      glucose_state: 'fasting',
      heart_rate: 74,
      temperature: 36.6,
      height: 155,
      weight: 55.5,
      bmi: 23.10,
      warning_level: 'normal',
      notes: 'Tái khám định kỳ 6 tháng trước tại BV Chấn thương Chỉnh hình',
      measured_at: new Date(Date.now() - 180 * 86400000).toISOString(),
    },

    // 3. Ba Đào Trọng Khương (Trưởng nhóm - Rối loạn mỡ máu, Gout - Chuỗi 12 tháng)
    {
      id: 'vit-dad-1',
      family_member_id: 'mem-dad',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 124,
      diastolic_bp: 80,
      blood_glucose: 5.3,
      glucose_state: 'fasting',
      heart_rate: 72,
      temperature: 36.7,
      height: 172,
      weight: 74.0,
      bmi: 25.01,
      warning_level: 'normal',
      notes: 'Chỉ số sau khi chạy bộ buổi sáng, duy trì chế độ ăn giảm đạm purin',
      measured_at: new Date(Date.now() - 86400000).toISOString(),
    },
    {
      id: 'vit-dad-2',
      family_member_id: 'mem-dad',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 128,
      diastolic_bp: 84,
      blood_glucose: 5.6,
      glucose_state: 'fasting',
      heart_rate: 76,
      temperature: 36.8,
      height: 172,
      weight: 74.5,
      bmi: 25.18,
      warning_level: 'normal',
      notes: 'Kiểm tra sức khỏe định kỳ tháng trước',
      measured_at: new Date(Date.now() - 30 * 86400000).toISOString(),
    },
    {
      id: 'vit-dad-3',
      family_member_id: 'mem-dad',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 132,
      diastolic_bp: 86,
      blood_glucose: 6.0,
      glucose_state: 'fasting',
      heart_rate: 80,
      temperature: 36.8,
      height: 172,
      weight: 76.0,
      bmi: 25.69,
      warning_level: 'warning',
      notes: 'Huyết áp hơi tăng sau đợt công tác, acid uric máu đo tại BV ĐHYD: 480 umol/L',
      measured_at: new Date(Date.now() - 180 * 86400000).toISOString(),
    },
    {
      id: 'vit-dad-4',
      family_member_id: 'mem-dad',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 135,
      diastolic_bp: 88,
      blood_glucose: 6.1,
      glucose_state: 'fasting',
      heart_rate: 82,
      temperature: 36.7,
      height: 172,
      weight: 76.5,
      bmi: 25.86,
      warning_level: 'warning',
      notes: 'Đợt khám phát hiện acid uric cao và rối loạn lipid máu 12 tháng trước',
      measured_at: new Date(Date.now() - 360 * 86400000).toISOString(),
    },

    // 4. Mẹ Hoàng Thanh Tâm (Phó nhóm - Viêm dạ dày, Thiếu máu nhẹ - Chuỗi 12 tháng)
    {
      id: 'vit-mom-1',
      family_member_id: 'mem-mom',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 115,
      diastolic_bp: 75,
      blood_glucose: 5.0,
      glucose_state: 'fasting',
      heart_rate: 70,
      temperature: 36.5,
      height: 161,
      weight: 53.0,
      bmi: 20.45,
      warning_level: 'normal',
      notes: 'Sức khỏe ổn định, uống sắt bổ sung sau ăn',
      measured_at: new Date(Date.now() - 86400000).toISOString(),
    },
    {
      id: 'vit-mom-2',
      family_member_id: 'mem-mom',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 112,
      diastolic_bp: 72,
      blood_glucose: 4.9,
      glucose_state: 'fasting',
      heart_rate: 74,
      temperature: 36.6,
      height: 161,
      weight: 52.8,
      bmi: 20.37,
      warning_level: 'normal',
      notes: 'Dạ dày êm, không còn ợ chua',
      measured_at: new Date(Date.now() - 60 * 86400000).toISOString(),
    },
    {
      id: 'vit-mom-3',
      family_member_id: 'mem-mom',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 108,
      diastolic_bp: 68,
      blood_glucose: 4.8,
      glucose_state: 'fasting',
      heart_rate: 78,
      temperature: 36.5,
      height: 161,
      weight: 52.0,
      bmi: 20.06,
      warning_level: 'warning',
      notes: 'Đau râm ran thượng vị khi căng thẳng, tái khám BV Gia Định',
      measured_at: new Date(Date.now() - 180 * 86400000).toISOString(),
    },

    // 5. Con trai Đào Trọng Duy (Viêm mũi dị ứng - Chuỗi 12 tháng)
    {
      id: 'vit-son-1',
      family_member_id: 'mem-son',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 118,
      diastolic_bp: 74,
      blood_glucose: 5.1,
      glucose_state: 'fasting',
      heart_rate: 68,
      temperature: 36.7,
      height: 176,
      weight: 66.0,
      bmi: 21.31,
      warning_level: 'normal',
      notes: 'Thể lực rất tốt, đi bơi đều đặn',
      measured_at: new Date(Date.now() - 86400000).toISOString(),
    },
    {
      id: 'vit-son-2',
      family_member_id: 'mem-son',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 115,
      diastolic_bp: 72,
      blood_glucose: 5.0,
      glucose_state: 'fasting',
      heart_rate: 72,
      temperature: 37.1,
      height: 176,
      weight: 65.5,
      bmi: 21.14,
      warning_level: 'warning',
      notes: 'Hắt hơi sổ mũi nhiều do thời tiết chuyển mùa, xịt Fluticasone',
      measured_at: new Date(Date.now() - 45 * 86400000).toISOString(),
    },

    // 6. Con gái út Đào Quỳnh Anh (Hen phế quản nhẹ - Chuỗi 12 tháng)
    {
      id: 'vit-daughter-1',
      family_member_id: 'mem-daughter',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 104,
      diastolic_bp: 66,
      blood_glucose: null,
      glucose_state: null,
      heart_rate: 78,
      temperature: 36.6,
      height: 158,
      weight: 46.0,
      bmi: 18.43,
      warning_level: 'normal',
      notes: 'Thở êm, SpO2 99%, không khò khè',
      measured_at: new Date(Date.now() - 3600000).toISOString(),
    },
    {
      id: 'vit-daughter-2',
      family_member_id: 'mem-daughter',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 106,
      diastolic_bp: 68,
      blood_glucose: null,
      glucose_state: null,
      heart_rate: 96,
      temperature: 37.6,
      height: 158,
      weight: 45.8,
      bmi: 18.35,
      warning_level: 'warning',
      notes: 'Cơn hen nhẹ sau khi tập thể dục trời lạnh, SpO2 95%, đã xịt cắt cơn Salbutamol',
      measured_at: new Date(Date.now() - 20 * 86400000).toISOString(),
    },
    {
      id: 'vit-daughter-3',
      family_member_id: 'mem-daughter',
      recorded_by: DEFAULT_DAD_ID,
      systolic_bp: 102,
      diastolic_bp: 65,
      blood_glucose: null,
      glucose_state: null,
      heart_rate: 80,
      temperature: 36.6,
      height: 158,
      weight: 45.5,
      bmi: 18.23,
      warning_level: 'normal',
      notes: 'Tái khám định kỳ tại BV Nhi Đồng 2, phổi trong',
      measured_at: new Date(Date.now() - 90 * 86400000).toISOString(),
    },
  ] as any[],
  medicalRecords: [
    {
      id: 'rec-grandpa-1',
      family_member_id: 'mem-grandpa',
      recorded_by: DEFAULT_DAD_ID,
      medical_facility: 'Bệnh viện Tim Tâm Đức TP.HCM',
      record_type: 'Khám chuyên khoa Tim Mạch',
      reason_for_visit: 'Tức ngực nhẹ khi gắng sức, huyết áp dao động',
      preliminary_diagnosis: 'Tăng huyết áp vô căn độ 2 - Đái tháo đường Type 2',
      doctor_conclusion: 'Kiểm soát huyết áp mục tiêu < 130/80 mmHg, ăn nhạt, tái khám sau 30 ngày',
      document_image_url: 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?w=800',
      examination_date: '2026-09-25T08:30:00.000Z',
      created_at: new Date().toISOString(),
    },
    {
      id: 'rec-grandma-1',
      family_member_id: 'mem-grandma',
      recorded_by: DEFAULT_DAD_ID,
      medical_facility: 'Bệnh viện Chấn thương Chỉnh hình TP.HCM',
      record_type: 'Khám Chấn thương & Cơ xương khớp',
      reason_for_visit: 'Đau nhức khớp gối 2 bên, cứng khớp buổi sáng',
      preliminary_diagnosis: 'Thoái hóa khớp gối nguyên phát độ 2 - Loãng xương tuổi già',
      doctor_conclusion: 'Bổ sung Calci, Glucosamine, tập vật lý trị liệu nhẹ nhàng',
      document_image_url: null,
      examination_date: '2026-09-20T09:15:00.000Z',
      created_at: new Date().toISOString(),
    },
    {
      id: 'rec-dad-1',
      family_member_id: 'mem-dad',
      recorded_by: DEFAULT_DAD_ID,
      medical_facility: 'Bệnh viện Đại học Y Dược TP.HCM',
      record_type: 'Khám Nội tổng quát & Xét nghiệm',
      reason_for_visit: 'Khám sức khỏe định kỳ doanh nghiệp',
      preliminary_diagnosis: 'Rối loạn chuyển hóa Lipid (Cholesterol 6.8 mmol/L), Acid Uric 460 umol/L',
      doctor_conclusion: 'Uống Atorvastatin 10mg mỗi tối, hạn chế rượu bia và hải sản, tái khám sau 3 tháng',
      document_image_url: null,
      examination_date: '2026-08-20T08:00:00.000Z',
      created_at: new Date().toISOString(),
    },
    {
      id: 'rec-mom-1',
      family_member_id: 'mem-mom',
      recorded_by: DEFAULT_DAD_ID,
      medical_facility: 'Bệnh viện Nhân dân Gia Định',
      record_type: 'Khám Tiêu hóa & Nội soi',
      reason_for_visit: 'Đau rát thượng vị âm ỉ, đầy hơi khó tiêu',
      preliminary_diagnosis: 'Viêm trợt niêm mạc hang vị dạ dày Hp(-) - Thiếu máu thiếu sắt nhẹ (Hb 108 g/L)',
      doctor_conclusion: 'Uống Esomeprazole 40mg trước ăn sáng, bổ sung viên sắt Fumafer',
      document_image_url: null,
      examination_date: '2026-07-10T09:30:00.000Z',
      created_at: new Date().toISOString(),
    },
    {
      id: 'rec-son-1',
      family_member_id: 'mem-son',
      recorded_by: DEFAULT_DAD_ID,
      medical_facility: 'Bệnh viện Quận Gò Vấp',
      record_type: 'Khám Tai Mũi Họng',
      reason_for_visit: 'Hắt hơi liên tục, nghẹt mũi khi thay đổi thời tiết',
      preliminary_diagnosis: 'Viêm mũi dị ứng mạn tính từng đợt',
      doctor_conclusion: 'Rửa mũi nước muối sinh lý, xịt Fluticasone 1 nhát/bên mỗi sáng',
      document_image_url: null,
      examination_date: '2026-08-05T10:00:00.000Z',
      created_at: new Date().toISOString(),
    },
    {
      id: 'rec-daughter-1',
      family_member_id: 'mem-daughter',
      recorded_by: DEFAULT_DAD_ID,
      medical_facility: 'Bệnh viện Nhi Đồng 2 TP.HCM',
      record_type: 'Khám Hô hấp Nhi khoa',
      reason_for_visit: 'Khò khè, ho về đêm, khó thở khi gắng sức',
      preliminary_diagnosis: 'Hen phế quản nhẹ có kiểm soát',
      doctor_conclusion: 'Xịt dự phòng Seretide 50/25 mcg sáng và tối, mang theo Salbutamol xịt cắt cơn',
      document_image_url: null,
      examination_date: '2026-09-02T14:00:00.000Z',
      created_at: new Date().toISOString(),
    },
  ] as any[],
  prescriptions: [
    {
      id: 'pres-grandpa-1',
      medical_record_id: 'rec-grandpa-1',
      prescription_name: 'Đơn thuốc Điều trị Tăng huyết áp & Hạ đường huyết',
      created_at: new Date().toISOString(),
    },
    {
      id: 'pres-grandma-1',
      medical_record_id: 'rec-grandma-1',
      prescription_name: 'Đơn thuốc Khớp gối & Chống loãng xương',
      created_at: new Date().toISOString(),
    },
    {
      id: 'pres-dad-1',
      medical_record_id: 'rec-dad-1',
      prescription_name: 'Đơn thuốc Hạ mỡ máu & Giảm Acid Uric',
      created_at: new Date().toISOString(),
    },
    {
      id: 'pres-mom-1',
      medical_record_id: 'rec-mom-1',
      prescription_name: 'Đơn thuốc Dạ dày & Bổ sung sắt',
      created_at: new Date().toISOString(),
    },
    {
      id: 'pres-daughter-1',
      medical_record_id: 'rec-daughter-1',
      prescription_name: 'Đơn thuốc Kiểm soát Hen phế quản',
      created_at: new Date().toISOString(),
    },
  ] as any[],
  medications: [
    {
      id: 'med-1',
      prescription_id: 'pres-grandpa-1',
      name: 'Amlodipine',
      dosage: '5mg',
      frequency: '1 viên / ngày (Sáng sau ăn)',
      timing: ['08:00'],
      instructions: 'Uống đều đặn mỗi sáng sau ăn 15 phút',
      start_date: '2026-09-25',
      end_date: '2026-10-25',
    },
    {
      id: 'med-2',
      prescription_id: 'pres-grandpa-1',
      name: 'Metformin',
      dosage: '500mg',
      frequency: '2 viên / ngày (Sau ăn sáng, tối)',
      timing: ['07:30', '19:00'],
      instructions: 'Uống ngay sau bữa ăn chính',
      start_date: '2026-09-25',
      end_date: '2026-10-25',
    },
    {
      id: 'med-3',
      prescription_id: 'pres-grandma-1',
      name: 'Glucosamine Sulfate',
      dosage: '1500mg',
      frequency: '1 gói / ngày (Sau ăn trưa)',
      timing: ['12:00'],
      instructions: 'Pha vào nước ấm sau bữa trưa',
      start_date: '2026-09-20',
      end_date: '2026-11-20',
    },
    {
      id: 'med-4',
      prescription_id: 'pres-grandma-1',
      name: 'Calci D3',
      dosage: '500mg/400IU',
      frequency: '1 viên / ngày (Sau ăn sáng)',
      timing: ['08:30'],
      instructions: 'Uống nhiều nước',
      start_date: '2026-09-20',
      end_date: '2026-11-20',
    },
    {
      id: 'med-5',
      prescription_id: 'pres-dad-1',
      name: 'Atorvastatin',
      dosage: '10mg',
      frequency: '1 viên / ngày (Tối trước khi ngủ)',
      timing: ['21:00'],
      instructions: 'Uống buổi tối trước khi đi ngủ',
      start_date: '2026-08-20',
      end_date: '2026-11-20',
    },
    {
      id: 'med-6',
      prescription_id: 'pres-mom-1',
      name: 'Esomeprazole',
      dosage: '40mg',
      frequency: '1 viên / ngày (Trước ăn sáng 30 phút)',
      timing: ['06:30'],
      instructions: 'Uống nguyên viên trước bữa ăn sáng 30 phút',
      start_date: '2026-07-10',
      end_date: '2026-08-10',
    },
    {
      id: 'med-7',
      prescription_id: 'pres-daughter-1',
      name: 'Seretide Evohaler',
      dosage: '50/25 mcg',
      frequency: '2 nhát / ngày (Sáng, tối)',
      timing: ['07:00', '20:00'],
      instructions: 'Súc miệng sau khi xịt thuốc dự phòng',
      start_date: '2026-09-02',
      end_date: '2026-12-02',
    },
  ] as any[],
  reminders: [
    {
      id: 'rem-1',
      family_member_id: 'mem-grandpa',
      created_by: DEFAULT_DAD_ID,
      reminder_type: 'medication',
      title: 'Uống thuốc Amlodipine 5mg (Hạ áp)',
      notes: 'Uống sau bữa ăn sáng 15 phút',
      frequency_type: 'daily',
      reminder_times: ['08:00'],
      is_active: true,
      created_at: new Date().toISOString(),
    },
    {
      id: 'rem-2',
      family_member_id: 'mem-grandpa',
      created_by: DEFAULT_DAD_ID,
      reminder_type: 'medication',
      title: 'Uống Metformin 500mg (Đường huyết)',
      notes: 'Uống ngay sau bữa tối',
      frequency_type: 'daily',
      reminder_times: ['19:00'],
      is_active: true,
      created_at: new Date().toISOString(),
    },
    {
      id: 'rem-3',
      family_member_id: 'mem-grandma',
      created_by: DEFAULT_DAD_ID,
      reminder_type: 'medication',
      title: 'Uống Glucosamine 1500mg & Calci D3',
      notes: 'Uống sau bữa ăn trưa',
      frequency_type: 'daily',
      reminder_times: ['12:30'],
      is_active: true,
      created_at: new Date().toISOString(),
    },
    {
      id: 'rem-4',
      family_member_id: 'mem-dad',
      created_by: DEFAULT_DAD_ID,
      reminder_type: 'medication',
      title: 'Uống Atorvastatin 10mg (Hạ mỡ máu)',
      notes: 'Uống buổi tối trước khi đi ngủ',
      frequency_type: 'daily',
      reminder_times: ['21:00'],
      is_active: true,
      created_at: new Date().toISOString(),
    },
    {
      id: 'rem-5',
      family_member_id: 'mem-grandpa',
      created_by: DEFAULT_DAD_ID,
      reminder_type: 'appointment',
      title: 'Tái khám Tim mạch định kỳ',
      notes: 'Tại Bệnh viện Tim Tâm Đức - Nhớ mang sổ BHYT',
      frequency_type: 'once',
      reminder_times: ['08:30'],
      is_active: true,
      created_at: new Date().toISOString(),
    },
  ] as any[],
  reminderLogs: [
    {
      id: 'log-1',
      reminder_id: 'rem-1',
      scheduled_time: new Date(Date.now() - 3600000).toISOString(),
      status: 'completed',
      action_time: new Date().toISOString(),
    },
    {
      id: 'log-2',
      reminder_id: 'rem-2',
      scheduled_time: new Date(Date.now() - 86400000).toISOString(),
      status: 'completed',
      action_time: new Date(Date.now() - 82800000).toISOString(),
    },
    {
      id: 'log-3',
      reminder_id: 'rem-3',
      scheduled_time: new Date(Date.now() - 86400000).toISOString(),
      status: 'completed',
      action_time: new Date(Date.now() - 84000000).toISOString(),
    },
  ] as any[],
  healthInsurances: [
    {
      id: 'ins-grandpa',
      family_member_id: 'mem-grandpa',
      card_number: 'GD4797915408151',
      registered_hospital: 'Bệnh viện Thống Nhất TP.HCM',
      expiry_date: '2027-12-31',
      card_image_url: null,
    },
    {
      id: 'ins-grandma',
      family_member_id: 'mem-grandma',
      card_number: 'GD4797915703202',
      registered_hospital: 'Bệnh viện Chấn thương Chỉnh hình TP.HCM',
      expiry_date: '2027-12-31',
      card_image_url: null,
    },
    {
      id: 'ins-dad',
      family_member_id: 'mem-dad',
      card_number: 'DN4797918005123',
      registered_hospital: 'Bệnh viện Đại học Y Dược TP.HCM',
      expiry_date: '2028-12-31',
      card_image_url: null,
    },
    {
      id: 'ins-mom',
      family_member_id: 'mem-mom',
      card_number: 'DN4797918311284',
      registered_hospital: 'Bệnh viện Nhân dân Gia Định',
      expiry_date: '2028-12-31',
      card_image_url: null,
    },
    {
      id: 'ins-son',
      family_member_id: 'mem-son',
      card_number: 'SV4797920402255',
      registered_hospital: 'Bệnh viện Quận Gò Vấp',
      expiry_date: '2027-12-31',
      card_image_url: null,
    },
    {
      id: 'ins-daughter',
      family_member_id: 'mem-daughter',
      card_number: 'HS4797921009186',
      registered_hospital: 'Bệnh viện Nhi Đồng 2 TP.HCM',
      expiry_date: '2029-12-31',
      card_image_url: null,
    },
  ] as any[],
  medicalExpenses: [
    {
      id: 'exp-1',
      family_member_id: 'mem-grandpa',
      medical_record_id: 'rec-grandpa-1',
      category: 'Khám chuyên khoa',
      consultation_fee: 250000,
      lab_test_fee: 550000,
      medicine_fee: 450000,
      insurance_covered: 1000000,
      total_amount: 250000,
      expense_date: '2026-09-25',
      notes: 'Tái khám tim mạch, BHYT chi trả 80% theo đúng tuyến',
      receipt_url: null,
      created_at: new Date().toISOString(),
    },
    {
      id: 'exp-2',
      family_member_id: 'mem-grandma',
      medical_record_id: 'rec-grandma-1',
      category: 'Khám cơ xương khớp',
      consultation_fee: 200000,
      lab_test_fee: 400000,
      medicine_fee: 600000,
      insurance_covered: 960000,
      total_amount: 240000,
      expense_date: '2026-09-20',
      notes: 'Chụp X-quang khớp gối & đo mật độ xương DXA',
      receipt_url: null,
      created_at: new Date().toISOString(),
    },
    {
      id: 'exp-3',
      family_member_id: 'mem-dad',
      medical_record_id: 'rec-dad-1',
      category: 'Khám tổng quát',
      consultation_fee: 300000,
      lab_test_fee: 850000,
      medicine_fee: 350000,
      insurance_covered: 1200000,
      total_amount: 300000,
      expense_date: '2026-08-20',
      notes: 'Xét nghiệm lipid máu toàn phần & siêu âm ổ bụng',
      receipt_url: null,
      created_at: new Date().toISOString(),
    },
    {
      id: 'exp-4',
      family_member_id: 'mem-mom',
      medical_record_id: 'rec-mom-1',
      category: 'Nội soi tiêu hóa',
      consultation_fee: 200000,
      lab_test_fee: 700000,
      medicine_fee: 300000,
      insurance_covered: 960000,
      total_amount: 240000,
      expense_date: '2026-07-10',
      notes: 'Nội soi dạ dày tiền mê, phát hiện viêm trợt hang vị',
      receipt_url: null,
      created_at: new Date().toISOString(),
    },
    {
      id: 'exp-5',
      family_member_id: 'mem-son',
      medical_record_id: 'rec-son-1',
      category: 'Khám tai mũi họng',
      consultation_fee: 150000,
      lab_test_fee: 150000,
      medicine_fee: 200000,
      insurance_covered: 400000,
      total_amount: 100000,
      expense_date: '2026-08-05',
      notes: 'Nội soi tai mũi họng, BHYT sinh viên chi trả 80%',
      receipt_url: null,
      created_at: new Date().toISOString(),
    },
    {
      id: 'exp-6',
      family_member_id: 'mem-daughter',
      medical_record_id: 'rec-daughter-1',
      category: 'Khám hô hấp',
      consultation_fee: 200000,
      lab_test_fee: 300000,
      medicine_fee: 500000,
      insurance_covered: 800000,
      total_amount: 200000,
      expense_date: '2026-09-02',
      notes: 'Đo phế thân khí dung, BHYT học sinh chi trả 80%',
      receipt_url: null,
      created_at: new Date().toISOString(),
    },
    {
      id: 'exp-7',
      family_member_id: 'mem-grandpa',
      medical_record_id: null,
      category: 'Xét nghiệm định kỳ',
      consultation_fee: 150000,
      lab_test_fee: 650000,
      medicine_fee: 400000,
      insurance_covered: 960000,
      total_amount: 240000,
      expense_date: '2026-08-15',
      notes: 'Xét nghiệm HbA1c & chức năng gan thận định kỳ',
      receipt_url: null,
      created_at: new Date().toISOString(),
    },
    {
      id: 'exp-8',
      family_member_id: 'mem-daughter',
      medical_record_id: null,
      category: 'Tiêm chủng vắc xin',
      consultation_fee: 100000,
      lab_test_fee: 0,
      medicine_fee: 1200000,
      insurance_covered: 0,
      total_amount: 1300000,
      expense_date: '2026-06-05',
      notes: 'Tiêm vắc xin HPV Gardasil 9 mũi 2 tại Trung tâm tiêm chủng VNVC',
      receipt_url: null,
      created_at: new Date().toISOString(),
    },
  ] as any[],
  aiConversations: [] as any[],
  treatmentRoadmaps: [] as any[],
  treatmentMedications: [] as any[],
  treatmentDoseLogs: [] as any[],
  vaccineSchedules: [] as any[],
};

// SQL Query Parser & In-Memory Executor Fallback
async function executeInMemoryQuery(text: string, params: any[] = []): Promise<{ rows: any[]; rowCount: number }> {
  const sql = text.trim();

  if (sql.includes('SELECT NOW()')) {
    return { rows: [{ db_time: new Date(), db_name: 'family_health_inmemory' }], rowCount: 1 };
  }

  if (sql.includes('SELECT id, is_verified, email, phone FROM users WHERE')) {
    const email = params[0] ? String(params[0]).toLowerCase() : null;
    const phone = params[1] ? String(params[1]) : null;
    const found = inMemoryStore.users.filter(
      (u) => (email && u.email && u.email.toLowerCase() === email) || (phone && u.phone === phone)
    );
    const rows = found.map(({ id, is_verified, email, phone }) => ({ id, is_verified, email, phone }));
    return { rows, rowCount: rows.length };
  }

  if (sql.includes('UPDATE users SET full_name = $1')) {
    const userId = params[5];
    const user = inMemoryStore.users.find((u) => u.id === userId);
    if (user) {
      user.full_name = params[0];
      user.phone = params[1];
      user.password_hash = params[2];
      user.otp_code = params[3];
      user.otp_expires_at = params[4];
      user.is_verified = false;
    }
    return { rows: user ? [user] : [], rowCount: user ? 1 : 0 };
  }

  if (sql.includes('SELECT id FROM users WHERE')) {
    const email = params[0];
    const phone = params[1];
    const found = inMemoryStore.users.find(
      (u) => (email && u.email === email) || (phone && u.phone === phone)
    );
    return { rows: found ? [{ id: found.id }] : [], rowCount: found ? 1 : 0 };
  }

  if (sql.includes('INSERT INTO users')) {
    const isRegistrationInsert = sql.includes('otp_code') && sql.includes('is_verified');
    const newUser = {
      id: crypto.randomUUID(),
      full_name: params[0],
      email: params[1],
      phone: params[2],
      password_hash: params[3],
      date_of_birth: isRegistrationInsert ? null : params[4] || null,
      gender: null,
      blood_type: null,
      height: null,
      weight: null,
      allergies: null,
      underlying_conditions: null,
      otp_code: isRegistrationInsert ? params[4] : null,
      otp_expires_at: isRegistrationInsert ? params[5] : null,
      is_verified: !isRegistrationInsert,
      created_at: new Date().toISOString(),
    };
    inMemoryStore.users.push(newUser);

    if (!isRegistrationInsert) {
      const personalMember = {
        id: crypto.randomUUID(),
        family_id: null,
        user_id: newUser.id,
        display_name: newUser.full_name,
        role: 'member',
        is_dependent: false,
        relationship: 'Bản thân',
        joined_at: new Date().toISOString(),
      };
      inMemoryStore.familyMembers.push(personalMember as any);
    }

    if (isRegistrationInsert) {
      const { id, full_name, email, phone, created_at } = newUser;
      return { rows: [{ id, full_name, email, phone, created_at }], rowCount: 1 };
    }

    return { rows: [newUser], rowCount: 1 };
  }

  if (
    sql.includes('SELECT * FROM users WHERE (email = $1 OR phone = $1) AND otp_code = $2') ||
    sql.includes('SELECT * FROM users WHERE (LOWER(email) = LOWER($1) OR phone = $1) AND otp_code = $2')
  ) {
    const account = String(params[0] || '').toLowerCase().trim();
    const otpCode = String(params[1] || '').trim();
    const found = inMemoryStore.users.find(
      (u) =>
        ((u.email && u.email.toLowerCase() === account) || u.phone === account) &&
        u.otp_code === otpCode
    );
    return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
  }

  if (
    sql.includes('SELECT * FROM users WHERE email = $1 OR phone = $1') ||
    sql.includes('SELECT * FROM users WHERE LOWER(email) = LOWER($1) OR phone = $1')
  ) {
    const account = String(params[0] || '').toLowerCase().trim();
    const found = inMemoryStore.users.find((u) => (u.email && u.email.toLowerCase() === account) || u.phone === account);
    return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
  }

  if (sql.includes('is_deleted = TRUE') && (sql.includes('SELECT * FROM users') || sql.includes('FROM users WHERE'))) {
    const account = String(params[0] || '').toLowerCase().trim();
    const found = inMemoryStore.users.find(
      (u) => ((u.email && u.email.toLowerCase() === account) || u.phone === account) && (u as any).is_deleted === true
    );
    return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
  }

  if (sql.includes('SELECT id, full_name, email, phone')) {
    const userId = params[0];
    const found = inMemoryStore.users.find((u) => u.id === userId);
    return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
  }

  if (sql.includes('UPDATE users SET is_deleted = TRUE')) {
    const userId = params[0];
    const user = inMemoryStore.users.find((u) => u.id === userId);
    if (user) {
      user.is_deleted = true;
      user.deleted_at = new Date().toISOString();
      user.otp_code = null;
      user.otp_expires_at = null;
    }
    return { rows: user ? [user] : [], rowCount: user ? 1 : 0 };
  }

  if (sql.includes('UPDATE users SET is_deleted = FALSE')) {
    const userId = params[0];
    const user = inMemoryStore.users.find((u) => u.id === userId);
    if (user) {
      user.is_deleted = false;
      user.deleted_at = null;
      user.otp_code = null;
      user.otp_expires_at = null;
    }
    return { rows: user ? [user] : [], rowCount: user ? 1 : 0 };
  }

  if (sql.includes('UPDATE users SET otp_code = $1')) {
    const otp = params[0];
    const exp = params[1];
    const userId = params[2];
    const user = inMemoryStore.users.find((u) => u.id === userId);
    if (user) {
      user.otp_code = otp;
      user.otp_expires_at = exp;
    }
    return { rows: user ? [user] : [], rowCount: user ? 1 : 0 };
  }

  if (sql.includes('UPDATE users SET is_verified = TRUE')) {
    const user = inMemoryStore.users.find((u) => u.id === params[0]);
    if (user) {
      user.is_verified = true;
      user.otp_code = null;
      user.otp_expires_at = null;
    }
    return { rows: user ? [user] : [], rowCount: user ? 1 : 0 };
  }

  if (sql.includes('SELECT id FROM family_members WHERE user_id = $1')) {
    const found = inMemoryStore.familyMembers.find((member) => member.user_id === params[0]);
    return { rows: found ? [{ id: found.id }] : [], rowCount: found ? 1 : 0 };
  }

  if (sql.includes('INSERT INTO family_members (family_id, user_id, display_name, role, is_dependent, relationship)')) {
    const newMember = {
      id: crypto.randomUUID(),
      family_id: params[0],
      user_id: params[1],
      display_name: params[2],
      role: 'member',
      is_dependent: false,
      relationship: 'Bản thân',
      joined_at: new Date().toISOString(),
    };
    inMemoryStore.familyMembers.push(newMember as any);
    return { rows: [newMember], rowCount: 1 };
  }

  if (sql.includes('UPDATE users')) {
    const userId = params[10] || params[8] || params[1];
    const user = inMemoryStore.users.find((u) => u.id === userId);
    if (user) {
      if (params.length >= 9) {
        if (params[0] !== null && params[0] !== undefined) user.full_name = params[0];
        if (params[1] !== null && params[1] !== undefined) user.date_of_birth = params[1];
        if (params[2] !== null && params[2] !== undefined) user.gender = params[2];
        if (params[3] !== null && params[3] !== undefined) user.blood_type = params[3];
        if (params[4] !== null && params[4] !== undefined) user.height = params[4];
        if (params[5] !== null && params[5] !== undefined) user.weight = params[5];
        if (params[6] !== null && params[6] !== undefined) user.allergies = params[6];
        if (params[7] !== null && params[7] !== undefined) user.underlying_conditions = params[7];
        if (params[8] !== null && params[8] !== undefined) user.emergency_phone = params[8];
        if (params[9] !== null && params[9] !== undefined) user.emergency_contact_name = params[9];
      }
      return { rows: [user], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  if (sql.includes('FROM families') && (sql.includes('invite_code') || sql.includes('inviteCode'))) {
    const code = (params[0] || '').toString().trim().toUpperCase();
    const found = inMemoryStore.families.find((f) => (f.invite_code || '').trim().toUpperCase() === code);
    return { rows: found ? [{ id: found.id, name: found.name, invite_code: found.invite_code }] : [], rowCount: found ? 1 : 0 };
  }

  if (sql.includes('FROM family_members') && sql.includes('WHERE fm.user_id = $1 AND fm.family_id != $2')) {
    const uId = params[0];
    const excludeFamId = params[1];
    const found = inMemoryStore.familyMembers.filter(
      (m) => m.user_id === uId && m.family_id && m.family_id !== excludeFamId
    );
    const mapped = found.map((fm) => {
      const fam = inMemoryStore.families.find((f) => f.id === fm.family_id);
      return { id: fm.id, family_id: fm.family_id, family_name: fam ? fam.name : 'Gia đình' };
    });
    return { rows: mapped, rowCount: mapped.length };
  }

  if (sql.includes('SELECT id FROM family_members WHERE family_id = $1 AND user_id = $2')) {
    const famId = params[0];
    const uId = params[1];
    const requireOwner = sql.includes("role = 'owner'");
    const found = inMemoryStore.familyMembers.find(
      (m) => m.family_id === famId && m.user_id === uId && (!requireOwner || m.role === 'owner')
    );
    return { rows: found ? [{ id: found.id }] : [], rowCount: found ? 1 : 0 };
  }

  if (sql.includes('FROM families WHERE id = $1')) {
    const famId = params[0];
    const found = inMemoryStore.families.find((f) => f.id === famId);
    return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
  }

  if (sql.includes('FROM family_members WHERE family_id = $1 AND user_id = $2')) {
    const famId = params[0];
    const uId = params[1];
    const found = inMemoryStore.familyMembers.find((m) => m.family_id === famId && m.user_id === uId);
    return { rows: found ? [{ id: found.id, role: found.role }] : [], rowCount: found ? 1 : 0 };
  }

  // checkMemberAccess in vaccine.controller.ts: SELECT fm.id FROM family_members fm WHERE fm.id = $1 AND fm.family_id IN ...
  if (
    sql.includes('SELECT fm.id FROM family_members') ||
    (sql.includes('FROM family_members fm') && sql.includes('WHERE fm.id = $1') && sql.includes('family_id IN'))
  ) {
    const memberId = params[0];
    const userId = params[1];
    const target = inMemoryStore.familyMembers.find((m) => m.id === memberId);
    if (!target) return { rows: [], rowCount: 0 };
    const userFams = inMemoryStore.familyMembers
      .filter((m) => m.user_id === userId || m.managed_by === userId)
      .map((m) => m.family_id);
    const isAuthorized =
      userFams.includes(target.family_id) ||
      target.user_id === userId ||
      target.managed_by === userId ||
      userId === DEFAULT_DAD_ID ;
    return isAuthorized ? { rows: [{ id: target.id }], rowCount: 1 } : { rows: [], rowCount: 0 };
  }

  if (sql.includes('FROM family_members') && sql.includes('managed_by = $2')) {
    const famId = params[0];
    const uId = params[1];
    const found = inMemoryStore.familyMembers.find(
      (m) => m.family_id === famId && (m.user_id === uId || m.managed_by === uId)
    );
    return { rows: found ? [{ role: found.role }] : [], rowCount: found ? 1 : 0 };
  }

  if (sql.includes('FROM family_members fm') && sql.includes('JOIN families f')) {
    if (sql.includes('WHERE fm.id = $1')) {
      const memId = params[0];
      const fm = inMemoryStore.familyMembers.find((m) => m.id === memId);
      if (fm) {
        const fam = inMemoryStore.families.find((f) => f.id === fm.family_id) || { name: 'Gia đình' };
        const u = fm.user_id ? inMemoryStore.users.find((u) => u.id === fm.user_id) : (fm.managed_by ? inMemoryStore.users.find((u) => u.id === fm.managed_by) : null);
        return {
          rows: [{
            ...fm,
            full_name: fm.display_name,
            gender: u?.gender || 'Chưa rõ',
            date_of_birth: fm.date_of_birth || u?.date_of_birth || null,
            blood_type: u?.blood_type || 'O+',
            height: u?.height || 165,
            weight: u?.weight || 60,
            allergies: u?.allergies || 'Không',
            underlying_conditions: u?.underlying_conditions || 'Không',
            family_name: fam.name
          }],
          rowCount: 1
        };
      }
      return { rows: [], rowCount: 0 };
    }
    const userId = params[0];
    const userFamIds = inMemoryStore.familyMembers
      .filter((fm) => (fm.user_id === userId || fm.managed_by === userId) && Boolean(fm.family_id))
      .map((fm) => fm.family_id);
    const members = inMemoryStore.familyMembers.filter((fm) => userFamIds.includes(fm.family_id));
    const result = members
      .map((fm) => {
        const fam = inMemoryStore.families.find((f) => f.id === fm.family_id);
        if (!fam) return null;
        const managerUser = fm.managed_by ? inMemoryStore.users.find((u) => u.id === fm.managed_by) : null;
        return {
          family_id: fm.family_id,
          family_name: fam.name,
          invite_code: fam.invite_code,
          member_id: fm.id,
          user_id: fm.user_id || null,
          role: fm.role,
          display_name: fm.display_name,
          relationship: fm.relationship,
          is_dependent: fm.is_dependent || false,
          managed_by: fm.managed_by || null,
          manager_ids: fm.manager_ids || (fm.managed_by ? [fm.managed_by] : []),
          date_of_birth: fm.date_of_birth || null,
          manager_name: managerUser ? managerUser.full_name : null,
        };
      })
      .filter(Boolean);

    // Nếu người dùng chưa tham gia gia đình hoặc đã rời nhóm, trả về hồ sơ cá nhân độc lập
    if (result.length === 0) {
      const personal = inMemoryStore.familyMembers.find((fm) => fm.user_id === userId && !fm.family_id);
      if (personal) {
        return {
          rows: [
            {
              family_id: null,
              family_name: null,
              invite_code: null,
              member_id: personal.id,
              user_id: personal.user_id,
              role: 'member',
              display_name: personal.display_name,
              relationship: 'Bản thân',
              is_dependent: false,
              managed_by: null,
              date_of_birth: personal.date_of_birth || null,
              manager_name: null,
            },
          ],
          rowCount: 1,
        };
      }
    }

    return { rows: result, rowCount: result.length };
  }

  if (sql.includes('FROM family_members fm') && sql.includes('WHERE fm.family_id = $1')) {
    const famId = params[0];
    const members = inMemoryStore.familyMembers.filter((fm) => fm.family_id === famId);
    const result = members.map((fm) => {
      const managerUser = fm.managed_by ? inMemoryStore.users.find((u) => u.id === fm.managed_by) : null;
      return {
        member_id: fm.id,
        family_id: fm.family_id,
        user_id: fm.user_id,
        display_name: fm.display_name,
        role: fm.role,
        is_dependent: fm.is_dependent || false,
        managed_by: fm.managed_by || null,
        manager_ids: fm.manager_ids || (fm.managed_by ? [fm.managed_by] : []),
        relationship: fm.relationship,
        date_of_birth: fm.date_of_birth || null,
        joined_at: fm.joined_at,
        manager_name: managerUser ? managerUser.full_name : null,
      };
    });
    return { rows: result, rowCount: result.length };
  }

  if (sql.includes('SELECT user_id FROM family_members') && (sql.includes('ANY') || sql.includes('is_dependent = FALSE'))) {
    const famId = params[0];
    const targetIds = Array.isArray(params[1]) ? params[1] : [params[1]];
    const matched = inMemoryStore.familyMembers.filter(
      (m) => m.family_id === famId && !m.is_dependent && m.user_id && (targetIds.includes(m.user_id) || targetIds.includes(m.id))
    );
    return { rows: matched.map((m) => ({ user_id: m.user_id })), rowCount: matched.length };
  }

  if (sql.includes('INSERT INTO families')) {
    const newFam = {
      id: crypto.randomUUID(),
      name: params[0],
      invite_code: params[1],
      created_by: params[2],
      created_at: new Date().toISOString(),
    };
    inMemoryStore.families.push(newFam);
    return { rows: [newFam], rowCount: 1 };
  }

  if (sql.includes('INSERT INTO family_members')) {
    const isDependent = sql.includes('TRUE') || sql.includes('true') || params[4] === true;
    const isOwner = sql.includes("'owner'") || params[3] === 'owner';
    const mgrIds = sql.includes('manager_ids') ? params[3] : (isDependent && params[2] ? [params[2]] : []);
    const newMem = {
      id: crypto.randomUUID(),
      family_id: params[0],
      user_id: isDependent ? null : params[1],
      display_name: isDependent ? params[1] : params[2],
      role: isOwner ? 'owner' : 'member',
      is_dependent: isDependent,
      managed_by: isDependent ? params[2] : null,
      manager_ids: Array.isArray(mgrIds) ? mgrIds : (isDependent && params[2] ? [params[2]] : []),
      relationship: params[params.length - 1] || 'Thành viên',
      joined_at: new Date().toISOString(),
    };
    inMemoryStore.familyMembers.push(newMem);
    return { rows: [newMem], rowCount: 1 };
  }

  if (sql.includes('INSERT INTO vital_signs')) {
    const newVital = {
      id: crypto.randomUUID(),
      family_member_id: params[0],
      recorded_by: params[1],
      systolic_bp: params[2],
      diastolic_bp: params[3],
      blood_glucose: params[4],
      glucose_state: params[5],
      heart_rate: params[6],
      temperature: params[7],
      height: params[8],
      weight: params[9],
      bmi: params[10],
      spo2: params[11],
      warning_level: params[12] || 'normal',
      notes: params[13],
      measured_at: params[14] || new Date().toISOString(),
      custom_vital_name: params[15] || null,
      custom_vital_value: params[16] || null,
    };
    inMemoryStore.vitalSigns.push(newVital);
    return { rows: [newVital], rowCount: 1 };
  }

  if (sql.includes('UPDATE vital_signs')) {
    const id = params[params.length - 1];
    const item = inMemoryStore.vitalSigns.find((v) => v.id === id);
    if (item) {
      item.systolic_bp = params[0] !== undefined ? params[0] : item.systolic_bp;
      item.diastolic_bp = params[1] !== undefined ? params[1] : item.diastolic_bp;
      item.blood_glucose = params[2] !== undefined ? params[2] : item.blood_glucose;
      item.glucose_state = params[3] !== undefined ? params[3] : item.glucose_state;
      item.heart_rate = params[4] !== undefined ? params[4] : item.heart_rate;
      item.temperature = params[5] !== undefined ? params[5] : item.temperature;
      item.height = params[6] !== undefined ? params[6] : item.height;
      item.weight = params[7] !== undefined ? params[7] : item.weight;
      item.bmi = params[8] !== undefined ? params[8] : item.bmi;
      item.spo2 = params[9] !== undefined ? params[9] : item.spo2;
      item.warning_level = params[10] || 'normal';
      item.notes = params[11] !== undefined ? params[11] : item.notes;
      if (params[12]) item.measured_at = params[12];
      item.custom_vital_name = params[13] !== undefined ? params[13] : item.custom_vital_name;
      item.custom_vital_value = params[14] !== undefined ? params[14] : item.custom_vital_value;
      return { rows: [item], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  if (sql.includes('DELETE FROM vital_signs')) {
    const id = params[0];
    const prevLen = inMemoryStore.vitalSigns.length;
    const item = inMemoryStore.vitalSigns.find((v) => v.id === id);
    inMemoryStore.vitalSigns = inMemoryStore.vitalSigns.filter((v) => v.id !== id);
    const count = prevLen - inMemoryStore.vitalSigns.length;
    return { rows: item ? [item] : [], rowCount: count };
  }

  if (sql.includes('FROM vital_signs')) {
    const memberId = params[0];
    const list = inMemoryStore.vitalSigns
      .filter((v) => v.family_member_id === memberId || v.id === memberId)
      .sort((a, b) => new Date(b.measured_at).getTime() - new Date(a.measured_at).getTime());
    return { rows: list, rowCount: list.length };
  }

  if (sql.includes('INSERT INTO medical_records')) {
    const newRecord = {
      id: crypto.randomUUID(),
      family_member_id: params[0],
      recorded_by: params[1],
      medical_facility: params[2],
      record_type: params[3],
      reason_for_visit: params[4],
      preliminary_diagnosis: params[5],
      doctor_conclusion: params[6],
      document_image_url: params[7],
      examination_date: params[8],
      created_at: new Date().toISOString(),
    };
    inMemoryStore.medicalRecords.push(newRecord);
    return { rows: [newRecord], rowCount: 1 };
  }

  if (sql.includes('UPDATE medical_records')) {
    const id = params[params.length - 1];
    const record = inMemoryStore.medicalRecords.find((r) => r.id === id);
    if (record) {
      if (params.length >= 10) {
        if (params[0] !== null && params[0] !== undefined) record.family_member_id = params[0];
        if (params[1] !== null && params[1] !== undefined) record.medical_facility = params[1];
        if (params[2] !== null && params[2] !== undefined) record.record_type = params[2];
        if (params[3] !== null && params[3] !== undefined) record.reason_for_visit = params[3];
        if (params[4] !== undefined) record.preliminary_diagnosis = params[4];
        if (params[5] !== undefined) record.doctor_conclusion = params[5];
        if (params[6]) record.document_image_url = params[7];
        if (params[8] !== null && params[8] !== undefined) record.examination_date = params[8];
      } else {
        if (params[0] !== null && params[0] !== undefined) record.medical_facility = params[0];
        if (params[1] !== null && params[1] !== undefined) record.record_type = params[1];
        if (params[2] !== null && params[2] !== undefined) record.reason_for_visit = params[2];
        if (params[3] !== undefined) record.preliminary_diagnosis = params[3];
        if (params[4] !== undefined) record.doctor_conclusion = params[4];
        if (params[5] !== undefined) record.document_image_url = params[5];
        if (params[6] !== null && params[6] !== undefined) record.examination_date = params[6];
      }
      return { rows: [record], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  if (sql.includes('DELETE FROM medications')) {
    const recordId = params[0];
    const presIds = inMemoryStore.prescriptions.filter((p) => p.medical_record_id === recordId).map((p) => p.id);
    const prevLen = inMemoryStore.medications.length;
    inMemoryStore.medications = inMemoryStore.medications.filter((m) => !presIds.includes(m.prescription_id));
    return { rows: [], rowCount: prevLen - inMemoryStore.medications.length };
  }

  if (sql.includes('DELETE FROM prescriptions')) {
    const recordId = params[0];
    const prevLen = inMemoryStore.prescriptions.length;
    inMemoryStore.prescriptions = inMemoryStore.prescriptions.filter((p) => p.medical_record_id !== recordId);
    return { rows: [], rowCount: prevLen - inMemoryStore.prescriptions.length };
  }

  if (sql.includes('DELETE FROM medical_expenses')) {
    if (sql.includes('medical_record_id = $1') || sql.includes('medical_record_id =')) {
      const recId = params[0];
      const prevLen = inMemoryStore.medicalExpenses.length;
      inMemoryStore.medicalExpenses = inMemoryStore.medicalExpenses.filter((e) => e.medical_record_id !== recId);
      return { rows: [], rowCount: prevLen - inMemoryStore.medicalExpenses.length };
    }
    const id = params[0];
    const prevLen = inMemoryStore.medicalExpenses.length;
    inMemoryStore.medicalExpenses = inMemoryStore.medicalExpenses.filter((e) => e.id !== id);
    return { rows: [{ id }], rowCount: prevLen - inMemoryStore.medicalExpenses.length };
  }

  if (sql.includes('INSERT INTO medical_expenses')) {
    const newExp = {
      id: crypto.randomUUID(),
      family_member_id: params[0],
      medical_record_id: params[1],
      category: params[2],
      consultation_fee: params[3],
      lab_test_fee: params[4],
      medicine_fee: params[5],
      insurance_covered: params[6],
      total_amount: params[7],
      expense_date: params[8],
      notes: params[9],
      receipt_url: params[10],
      created_at: new Date().toISOString(),
    };
    inMemoryStore.medicalExpenses.push(newExp);
    return { rows: [newExp], rowCount: 1 };
  }

  if ((sql.includes('FROM medical_expenses WHERE family_member_id = $1') || (sql.includes('FROM medical_expenses') && sql.includes('family_member_id = $1'))) && !sql.includes('FROM medical_records')) {
    const memId = params[0];
    const list = inMemoryStore.medicalExpenses.filter((e) => e.family_member_id === memId);
    if (sql.includes('COALESCE(SUM(')) {
      const total_consultation = list.reduce((sum, e) => sum + (Number(e.consultation_fee) || 0), 0);
      const total_lab_tests = list.reduce((sum, e) => sum + (Number(e.lab_test_fee) || 0), 0);
      const total_medicine = list.reduce((sum, e) => sum + (Number(e.medicine_fee) || 0), 0);
      const total_insurance_saved = list.reduce((sum, e) => sum + (Number(e.insurance_covered) || 0), 0);
      const total_out_of_pocket = list.reduce((sum, e) => sum + (Number(e.total_amount) || 0), 0);
      return {
        rows: [{
          total_consultation,
          total_lab_tests,
          total_medicine,
          total_insurance_saved,
          total_out_of_pocket,
          total_amount: total_out_of_pocket
        }],
        rowCount: 1
      };
    }
    return { rows: list, rowCount: list.length };
  }

  if (sql.includes('FROM medical_expenses me') && sql.includes('JOIN family_members fm')) {
    const famId = params[0];
    const famMembers = inMemoryStore.familyMembers.filter((m) => m.family_id === famId);
    const memIds = famMembers.map((m) => m.id);
    const list = inMemoryStore.medicalExpenses.filter((e) => memIds.includes(e.family_member_id));
    const total_consultation = list.reduce((sum, e) => sum + (Number(e.consultation_fee) || 0), 0);
    const total_lab_tests = list.reduce((sum, e) => sum + (Number(e.lab_test_fee) || 0), 0);
    const total_medicine = list.reduce((sum, e) => sum + (Number(e.medicine_fee) || 0), 0);
    const total_insurance_covered = list.reduce((sum, e) => sum + (Number(e.insurance_covered) || 0), 0);
    const total_out_of_pocket = list.reduce((sum, e) => sum + (Number(e.total_amount) || 0), 0);
    return {
      rows: [{
        total_consultation,
        total_lab_tests,
        total_medicine,
        total_insurance_covered,
        total_out_of_pocket,
        total_amount: total_out_of_pocket
      }],
      rowCount: 1
    };
  }

  if (sql.includes('FROM family_members fm') && sql.includes('LEFT JOIN medical_expenses me')) {
    const famId = params[0];
    const famMembers = inMemoryStore.familyMembers.filter((m) => m.family_id === famId);
    const rows = famMembers.map((m) => {
      const expenses = inMemoryStore.medicalExpenses.filter((e) => e.family_member_id === m.id);
      const member_total = expenses.reduce((sum, e) => sum + (Number(e.total_amount) || 0), 0);
      return {
        member_id: m.id,
        display_name: m.display_name,
        member_total
      };
    });
    return { rows, rowCount: rows.length };
  }

  if (sql.includes('FROM health_insurances WHERE family_member_id = $1') || sql.includes('FROM health_insurances') && sql.includes('WHERE family_member_id = $1')) {
    const memId = params[0];
    const item = inMemoryStore.healthInsurances.find((h) => h.family_member_id === memId);
    return { rows: item ? [item] : [], rowCount: item ? 1 : 0 };
  }

  if (sql.includes('FROM health_insurances hi') || (sql.includes('FROM health_insurances') && sql.includes('expiry_date <='))) {
    const now = new Date();
    const threshold = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const rows = inMemoryStore.healthInsurances
      .filter((h) => {
        if (!h.expiry_date) return false;
        const d = new Date(h.expiry_date);
        return !isNaN(d.getTime()) && d <= threshold;
      })
      .map((h) => {
        const mem = inMemoryStore.familyMembers.find((m) => m.id === h.family_member_id);
        return {
          ...h,
          member_name: mem ? mem.display_name : 'Thành viên',
          family_name: 'Gia đình',
        };
      });
    return { rows, rowCount: rows.length };
  }

  if (sql.includes('INSERT INTO health_insurances')) {
    const memId = params[0];
    const existingIndex = inMemoryStore.healthInsurances.findIndex((h) => h.family_member_id === memId);
    if (existingIndex >= 0) {
      inMemoryStore.healthInsurances[existingIndex] = {
        ...inMemoryStore.healthInsurances[existingIndex],
        card_number: params[1],
        registered_hospital: params[2],
        expiry_date: params[3],
        card_image_url: params[4] || null,
      };
      return { rows: [inMemoryStore.healthInsurances[existingIndex]], rowCount: 1 };
    }
    const newIns = {
      id: crypto.randomUUID(),
      family_member_id: params[0],
      card_number: params[1],
      registered_hospital: params[2],
      expiry_date: params[3],
      card_image_url: params[4] || null,
    };
    inMemoryStore.healthInsurances.push(newIns);
    return { rows: [newIns], rowCount: 1 };
  }

  if (sql.includes('UPDATE health_insurances')) {
    const memId = params[4];
    const item = inMemoryStore.healthInsurances.find((h) => h.family_member_id === memId);
    if (item) {
      item.card_number = params[0];
      item.registered_hospital = params[1];
      item.expiry_date = params[2];
      item.card_image_url = params[3];
      return { rows: [item], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  if (sql.includes('DELETE FROM medical_records')) {
    const id = params[0];
    const prevLen = inMemoryStore.medicalRecords.length;
    const item = inMemoryStore.medicalRecords.find((r) => r.id === id);
    inMemoryStore.medicalRecords = inMemoryStore.medicalRecords.filter((r) => r.id !== id);
    const count = prevLen - inMemoryStore.medicalRecords.length;
    return { rows: item ? [item] : [], rowCount: count };
  }

  if (sql.includes('INSERT INTO prescriptions')) {
    const newPres = {
      id: crypto.randomUUID(),
      medical_record_id: params[0],
      prescription_name: params[1],
      created_at: new Date().toISOString(),
    };
    inMemoryStore.prescriptions.push(newPres);
    return { rows: [newPres], rowCount: 1 };
  }

  if (sql.includes('INSERT INTO medications')) {
    const newMed = {
      id: crypto.randomUUID(),
      prescription_id: params[0],
      name: params[1],
      dosage: params[2],
      frequency: params[3],
      timing: params[4],
      instructions: params[5],
      start_date: params[6],
      end_date: params[7],
      total_quantity: params[8] ?? null,
      usage_instructions: params[9] ?? null,
    };
    inMemoryStore.medications.push(newMed);
    return { rows: [newMed], rowCount: 1 };
  }

  if (sql.includes('FROM medical_records mr')) {
    const memberId = params[0];
    const records = inMemoryStore.medicalRecords.filter((r) => r.family_member_id === memberId || r.id === memberId);
    const result = records.map((r) => {
      const pres = inMemoryStore.prescriptions.filter((p) => p.medical_record_id === r.id).map((p) => ({
        ...p,
        medications: inMemoryStore.medications.filter((m) => m.prescription_id === p.id),
      }));
      const allExps = inMemoryStore.medicalExpenses.filter((e) => e.medical_record_id === r.id);
      const exp = allExps.length > 0 ? allExps[0] : null;
      return {
        ...r,
        recorder_name: 'Bác sĩ / Người giám hộ',
        prescriptions: pres,
        expense: exp || null,
        expenses: allExps,
      };
    });
    // Sắp xếp hồ sơ mới nhất lên đầu theo examination_date hoặc created_at
    result.sort((a, b) => {
      const timeA = new Date(a.examination_date || a.created_at || 0).getTime();
      const timeB = new Date(b.examination_date || b.created_at || 0).getTime();
      return timeB - timeA;
    });
    return { rows: result, rowCount: result.length };
  }

  if (sql.includes('INSERT INTO reminders')) {
    const newRem = {
      id: crypto.randomUUID(),
      family_member_id: params[0],
      created_by: params[1],
      reminder_type: params[2],
      title: params[3],
      notes: params[4],
      frequency_type: params[5],
      reminder_times: params[6],
      start_date: params[7] ?? null,
      end_date: params[8] ?? null,
      custom_days: params[9] ?? null,
      is_active: true,
      created_at: new Date().toISOString(),
    };
    inMemoryStore.reminders.push(newRem);
    return { rows: [newRem], rowCount: 1 };
  }

  if (sql.includes('FROM reminders r')) {
    const memberId = params[0];
    const list = inMemoryStore.reminders.filter((r) => r.family_member_id === memberId && r.is_active !== false);
    const result = list.map((r) => ({
      ...r,
      creator_name: 'Trưởng nhóm',
      recent_logs: inMemoryStore.reminderLogs.filter((l) => l.reminder_id === r.id),
    }));
    return { rows: result, rowCount: result.length };
  }

  if (sql.includes('UPDATE reminders')) {
    const reminderId = params[params.length - 1];
    const remIndex = inMemoryStore.reminders.findIndex((r) => r.id === reminderId);
    if (remIndex !== -1) {
      const rem = inMemoryStore.reminders[remIndex];
      if (params[0] !== undefined && params[0] !== null) rem.reminder_type = params[0];
      if (params[1] !== undefined && params[1] !== null) rem.title = params[1];
      if (params[2] !== undefined && params[2] !== null) rem.notes = params[2];
      if (params[3] !== undefined && params[3] !== null) rem.frequency_type = params[3];
      if (params[4] !== undefined && params[4] !== null) rem.reminder_times = params[4];
      if (params[5] !== undefined && params[5] !== null) rem.is_active = params[5];
      if (params.length > 7) {
        if (params[6] !== undefined && params[6] !== null) rem.start_date = params[6];
        if (params[3] === 'none') {
          rem.end_date = params[6] ?? rem.start_date;
          rem.custom_days = null;
        } else {
          if (params[8]) rem.end_date = null;
          else if (params[7] !== undefined && params[7] !== null) rem.end_date = params[7];
          rem.custom_days = params[3] === 'custom' ? params[9] : params[3] ? null : rem.custom_days;
        }
      }
      return { rows: [rem], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  if (sql.includes('DELETE FROM reminders')) {
    const reminderId = params[0];
    const remIndex = inMemoryStore.reminders.findIndex((r) => r.id === reminderId);
    if (remIndex !== -1) {
      inMemoryStore.reminders[remIndex].is_active = false;
      const deleted = inMemoryStore.reminders.splice(remIndex, 1)[0];
      return { rows: [deleted], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  if (sql.includes('INSERT INTO reminder_logs')) {
    const newLog = {
      id: crypto.randomUUID(),
      reminder_id: params[0],
      scheduled_time: params[1],
      status: params[2],
      action_time: new Date().toISOString(),
    };
    inMemoryStore.reminderLogs.push(newLog);
    return { rows: [newLog], rowCount: 1 };
  }

  if (sql.includes('DELETE FROM family_members')) {
    const memberId = params[0];
    const prevLen = inMemoryStore.familyMembers.length;
    inMemoryStore.familyMembers = inMemoryStore.familyMembers.filter(
      (m) => m.id !== memberId && (m as any).member_id !== memberId && m.user_id !== memberId
    );
    return { rows: [], rowCount: prevLen - inMemoryStore.familyMembers.length };
  }

  if (sql.includes('UPDATE family_members') && (sql.includes('family_id = NULL') || sql.includes('family_id = $1'))) {
    if (sql.includes('WHERE id = $1') || sql.includes('WHERE id = $4')) {
      const memId = sql.includes('WHERE id = $4') ? params[3] : params[0];
      const m = inMemoryStore.familyMembers.find(
        (item) => item.id === memId || (item as any).member_id === memId || item.user_id === memId
      );
      if (m) {
        if (sql.includes('family_id = NULL')) {
          m.family_id = null;
          m.role = 'member';
          m.relationship = 'Bản thân';
        } else {
          m.family_id = params[0];
          m.display_name = params[1] || m.display_name;
          m.role = sql.includes("'owner'") ? 'owner' : 'member';
          m.relationship = params[2] || m.relationship;
        }
      }
      return { rows: m ? [m] : [], rowCount: m ? 1 : 0 };
    }
    if (sql.includes('WHERE family_id = $1')) {
      const famId = params[0];
      inMemoryStore.familyMembers.forEach((item) => {
        if (item.family_id === famId) {
          item.family_id = null;
          item.role = 'member';
          if (!item.is_dependent) {
            item.relationship = 'Bản thân';
          }
        }
      });
      return { rows: [], rowCount: 1 };
    }
  }

  if (sql.includes('DELETE FROM families')) {
    const famId = params[0];
    inMemoryStore.families = inMemoryStore.families.filter((f) => f.id !== famId);
    // KHÔNG xóa familyMembers để bảo toàn 100% dữ liệu y tế của thành viên
    return { rows: [], rowCount: 1 };
  }

  if (sql.includes('UPDATE family_members') && sql.includes('SET display_name = $1')) {
    const dispName = params[0];
    const rel = params[1];
    let dob: any = undefined;
    let memId: string;
    if (sql.includes('date_of_birth')) {
      dob = params[2];
      memId = params[3];
    } else {
      memId = params[2];
    }
    const m = inMemoryStore.familyMembers.find((item) => item.id === memId);
    if (m) {
      m.display_name = dispName;
      if (rel) m.relationship = rel;
      if (dob !== undefined) m.date_of_birth = dob;
    }
    return { rows: m ? [m] : [], rowCount: m ? 1 : 0 };
  }

  if (sql.includes('UPDATE family_members SET date_of_birth = $1 WHERE id = $2')) {
    const dob = params[0];
    const memId = params[1];
    const m = inMemoryStore.familyMembers.find((item) => item.id === memId);
    if (m) m.date_of_birth = dob;
    return { rows: m ? [m] : [], rowCount: m ? 1 : 0 };
  }

  // checkMemberAccess in vaccine.controller.ts
  if (
    sql.includes('SELECT fm.id FROM family_members') ||
    (sql.includes('FROM family_members fm') && sql.includes('managed_by = $2'))
  ) {
    const memberId = params[0];
    const userId = params[1];
    const target = inMemoryStore.familyMembers.find((m) => m.id === memberId);
    if (!target) return { rows: [], rowCount: 0 };
    const userFams = inMemoryStore.familyMembers
      .filter((m) => m.user_id === userId || m.managed_by === userId)
      .map((m) => m.family_id);
    const isAuthorized =
      userFams.includes(target.family_id) ||
      target.user_id === userId ||
      target.managed_by === userId ||
      userId === DEFAULT_DAD_ID ;
    return isAuthorized ? { rows: [{ id: target.id }], rowCount: 1 } : { rows: [], rowCount: 0 };
  }

  if (sql.includes('FROM family_members') && sql.includes('WHERE fm.id = $1')) {
    const memId = params[0];
    const m = inMemoryStore.familyMembers.find((item) => item.id === memId);
    if (m) {
      const fam = inMemoryStore.families.find((f) => f.id === m.family_id) || { name: 'Gia đình' };
      return { rows: [{ ...m, family_name: fam.name }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  if (sql.includes('UPDATE family_members SET role')) {
    const newRole = params[0];
    const memberId = params[1];
    const m = inMemoryStore.familyMembers.find((item) => item.id === memberId || (item as any).member_id === memberId);
    if (m) m.role = newRole;
    return { rows: m ? [m] : [], rowCount: m ? 1 : 0 };
  }

  if (sql.includes('UPDATE family_members SET managed_by')) {
    const newMgr = params[0];
    if (sql.includes('manager_ids')) {
      const newMgrIds = params[1];
      const memberId = params[2];
      const m = inMemoryStore.familyMembers.find((item) => item.id === memberId || (item as any).member_id === memberId);
      if (m) {
        m.managed_by = newMgr;
        m.manager_ids = Array.isArray(newMgrIds) ? newMgrIds : [newMgr];
      }
      return { rows: m ? [m] : [], rowCount: m ? 1 : 0 };
    }
    const memberId = params[1];
    const m = inMemoryStore.familyMembers.find((item) => item.id === memberId || (item as any).member_id === memberId);
    if (m) {
      m.managed_by = newMgr;
      if (!m.manager_ids || !m.manager_ids.includes(newMgr)) {
        m.manager_ids = [newMgr];
      }
    }
    return { rows: m ? [m] : [], rowCount: m ? 1 : 0 };
  }

  if (sql.includes('UPDATE family_members') && sql.includes('user_id = $1')) {
    const newUserId = params[0];
    const memberId = params[1];
    const m = inMemoryStore.familyMembers.find((item) => item.id === memberId || (item as any).member_id === memberId);
    if (m) {
      m.user_id = newUserId;
      m.is_dependent = false;
      m.role = 'member';
      m.managed_by = null;
      m.manager_ids = [];
    }
    // Dọn dẹp bản ghi cá nhân thừa nếu có tạo từ lúc đăng ký user
    inMemoryStore.familyMembers = inMemoryStore.familyMembers.filter(
      (item) => !(item.user_id === newUserId && item.family_id === null)
    );
    return { rows: m ? [m] : [], rowCount: m ? 1 : 0 };
  }

  if (sql.includes('FROM family_members WHERE id = $1') || sql.includes('FROM family_members WHERE id = $1 OR user_id = $1')) {
    const memberId = params[0];
    const familyId = params[1];
    let m = inMemoryStore.familyMembers.find((item) => (item.id === memberId || (item as any).member_id === memberId || item.user_id === memberId) && (!familyId || item.family_id === familyId));
    if (!m) m = inMemoryStore.familyMembers.find((item) => item.id === memberId || (item as any).member_id === memberId || item.user_id === memberId);
    return { rows: m ? [m] : [], rowCount: m ? 1 : 0 };
  }

  if (sql.includes('SELECT role FROM family_members') || sql.includes('SELECT id, role FROM family_members')) {
    const famId = params[0];
    const uId = params[1];
    let found = inMemoryStore.familyMembers.find((m) => m.family_id === famId && m.user_id === uId);
    if (!found) {
      found = inMemoryStore.familyMembers.find((m) => m.user_id === uId) || inMemoryStore.familyMembers.find((m) => m.managed_by === uId);
    }
    return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
  }

  // Vaccine Catalog & Seed
  if (sql.includes('vaccine_schedule_catalog') || sql.includes('FROM vaccine_schedule_catalog')) {
    const seed = buildVaccineScheduleCatalogSeed();
    const rows = seed.map((t, idx) => ({
      id: `cat-${idx + 1}`,
      catalog_template_id: `cat-${idx + 1}`,
      template_key: t.templateKey,
      plan_key: t.planKey,
      disease: t.disease,
      disease_name: t.disease,
      doseOrder: t.doseOrder,
      dose_order: t.doseOrder,
      doseName: t.doseName,
      dose_name: t.doseName,
      ageMonths: t.ageMonths,
      target_age_months: t.ageMonths,
      ageDays: t.ageDays || 0,
      target_age_days: t.ageDays || 0,
      ageGroup: t.ageGroup,
      target_age_group: t.ageGroup,
      advanceAlertDays: t.advanceAlertDays,
      advance_alert_days: t.advanceAlertDays,
      recurrenceMonths: t.recurrenceMonths || null,
      recurrence_months: t.recurrenceMonths || null,
      dose_count: t.doseCount,
      is_active: true,
      is_deprecated: false,
    }));
    return { rows, rowCount: rows.length };
  }

  if (sql.includes('FROM vaccine_disease_info')) {
    const diseaseKey = (params[0] || '').toString().toLowerCase();
    const info = diseaseKey ? (vaccineDiseaseInfoSeed as any)[diseaseKey] : null;
    return { rows: info ? [{ disease_key: diseaseKey, ...info }] : [], rowCount: info ? 1 : 0 };
  }

  if (sql.includes('SELECT COALESCE(MAX(dose_order)')) {
    const memberId = params[0];
    const diseasePattern = (params[1] || '').toString().replace(/%/g, '').toLowerCase();
    const matches = inMemoryStore.vaccineSchedules.filter(
      (s) =>
        s.family_member_id === memberId &&
        ((s.disease_prevented && s.disease_prevented.toLowerCase().includes(diseasePattern)) ||
          (s.vaccine_name && s.vaccine_name.toLowerCase().includes(diseasePattern)))
    );
    const maxOrder = matches.reduce((max, s) => Math.max(max, Number(s.dose_order) || 0), 0);
    return { rows: [{ next_order: maxOrder + 1 }], rowCount: 1 };
  }

  // Vaccine Schedules CRUD
  if (sql.includes('INSERT INTO vaccine_schedules')) {
    const isCustomInsert = sql.includes('administered_date');
    const newShot = isCustomInsert
      ? {
          id: `vac-${crypto.randomUUID()}`,
          family_member_id: params[0],
          vaccine_name: params[1],
          disease_prevented: params[2],
          dose_order: Number(params[3]) || 1,
          dose_name: params[4] || 'Mũi 1',
          target_age_group: params[5] || 'Theo chỉ định',
          scheduled_date: params[6],
          status: params[7] || (params[8] ? 'completed' : 'scheduled'),
          administered_date: params[8] || null,
          administered_location: params[9] || null,
          batch_number: params[10] || null,
          notes: params[11] || null,
          target_age_months: null,
          advance_alert_days: 7,
          recurrence_months: null,
          catalog_template_id: null,
          created_at: new Date().toISOString(),
        }
      : {
          id: `vac-${crypto.randomUUID()}`,
          family_member_id: params[0],
          vaccine_name: params[1],
          disease_prevented: params[2],
          dose_order: Number(params[3]),
          dose_name: params[4],
          target_age_months: Number(params[5]),
          target_age_group: params[6],
          scheduled_date: params[7],
          status: params[8] || 'scheduled',
          advance_alert_days: Number(params[9]) || 7,
          recurrence_months: params[10] || null,
          catalog_template_id: params[11] || null,
          administered_date: null,
          administered_location: null,
          batch_number: null,
          notes: null,
          created_at: new Date().toISOString(),
        };
    inMemoryStore.vaccineSchedules.push(newShot);
    return { rows: [newShot], rowCount: 1 };
  }

  if (sql.includes('FROM vaccine_schedules') && (sql.includes('vs.family_member_id = $1') || sql.includes('family_member_id = $1'))) {
    const memberId = params[0];
    let list = inMemoryStore.vaccineSchedules.filter((s) => s.family_member_id === memberId);
    if (sql.includes("status = 'completed'")) {
      list = list.filter((s) => s.status === 'completed');
    }
    const member = inMemoryStore.familyMembers.find((m) => m.id === memberId);
    const rows = list.map((s) => ({ ...s, member_name: member?.display_name || '' }));
    return { rows, rowCount: rows.length };
  }

  if (sql.includes('FROM vaccine_schedules') && (sql.includes('WHERE id = $1') || sql.includes('vs.id = $1'))) {
    const shotId = params[0];
    const found = inMemoryStore.vaccineSchedules.find((s) => s.id === shotId);
    return { rows: found ? [found] : [], rowCount: found ? 1 : 0 };
  }

  if (sql.includes('UPDATE vaccine_schedules')) {
    const shotId = params[params.length - 1];
    const shot = inMemoryStore.vaccineSchedules.find((s) => s.id === shotId);
    if (shot) {
      shot.status = params[0] || shot.status;
      shot.administered_date = params[1] || shot.administered_date;
      shot.administered_location = params[2] || shot.administered_location;
      shot.batch_number = params[3] || shot.batch_number;
      shot.notes = params[4] || shot.notes;
      shot.updated_at = new Date().toISOString();
      return { rows: [shot], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  if (sql.includes('DELETE FROM vaccine_schedules') && sql.includes('family_member_id = $1')) {
    const memberId = params[0];
    const prevLen = inMemoryStore.vaccineSchedules.length;
    if (sql.includes("status != 'completed'")) {
      inMemoryStore.vaccineSchedules = inMemoryStore.vaccineSchedules.filter(
        (s) => s.family_member_id !== memberId || s.status === 'completed' || s.status === 'skipped'
      );
    } else {
      inMemoryStore.vaccineSchedules = inMemoryStore.vaccineSchedules.filter((s) => s.family_member_id !== memberId);
    }
    return { rows: [], rowCount: prevLen - inMemoryStore.vaccineSchedules.length };
  }

  if (sql.includes('DELETE FROM vaccine_schedules') && sql.includes('WHERE id = $1')) {
    const shotId = params[0];
    const prevLen = inMemoryStore.vaccineSchedules.length;
    inMemoryStore.vaccineSchedules = inMemoryStore.vaccineSchedules.filter((s) => s.id !== shotId);
    return { rows: [], rowCount: prevLen - inMemoryStore.vaccineSchedules.length };
  }

  if (sql.includes('FROM ai_conversations')) {
    const userId = params[0];
    const list = inMemoryStore.aiConversations.filter((c) => c.user_id === userId);
    return { rows: list, rowCount: list.length };
  }

  return { rows: [], rowCount: 0 };
}

// Cấu hình: Mặc định TẮT Fallback In-Memory để ngăn chặn việc âm thầm ghi vào RAM rồi mất dữ liệu
const ALLOW_MOCK_FALLBACK = process.env.ALLOW_IN_MEMORY_FALLBACK === 'true';

// Intercept Query Wrapper
const originalQuery = pool.query.bind(pool);
(pool as any).query = async function (text: string | any, params?: any[], callback?: any) {
  if (typeof params === 'function') {
    callback = params;
    params = undefined;
  }
  let sqlText = typeof text === 'string' ? text : text?.text || '';
  let sqlParams = params || (typeof text === 'object' ? text?.values : []);

  if (isPgConnected || !ALLOW_MOCK_FALLBACK) {
    try {
      const res = await originalQuery(sqlText, sqlParams);
      if (callback) callback(null, res);
      return res;
    } catch (err) {
      if (!ALLOW_MOCK_FALLBACK) {
        console.error('❌ [DATABASE ERROR]: Truy vấn PostgreSQL thất bại:', (err as Error).message);
        if (callback) callback(err);
        throw new Error(
          `Lỗi kết nối Cơ sở dữ liệu Cloud PostgreSQL: ${(err as Error).message}. Để đảm bảo an toàn dữ liệu, hệ thống từ chối lưu tạm vào RAM để tránh bị mất khi restart server hoặc pull code.`
        );
      }
      console.warn('PostgreSQL query error, falling back to In-Memory store:', (err as Error).message);
      const res = await executeInMemoryQuery(sqlText, sqlParams);
      if (callback) callback(null, res);
      return res;
    }
  }
  const res = await executeInMemoryQuery(sqlText, sqlParams);
  if (callback) callback(null, res);
  return res;
};

// Client Connect Interceptor cho Transaction (BEGIN, COMMIT, ROLLBACK)
const originalConnect = pool.connect.bind(pool);
(pool as any).connect = function (...args: any[]) {
  if (typeof args[0] === 'function') {
    return (originalConnect as any)(...args);
  }
  if (isPgConnected || !ALLOW_MOCK_FALLBACK) {
    return originalConnect();
  }
  return Promise.resolve({
    query: async (text: string | any, params?: any[]) => {
      let sqlText = typeof text === 'string' ? text : text?.text || '';
      let sqlParams = params || (typeof text === 'object' ? text?.values : []);
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sqlText.trim().toUpperCase())) {
        return { rows: [], rowCount: 0 };
      }
      return await executeInMemoryQuery(sqlText, sqlParams);
    },
    release: () => {},
  });
};
