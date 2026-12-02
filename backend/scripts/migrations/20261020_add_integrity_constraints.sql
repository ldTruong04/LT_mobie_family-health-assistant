-- Bảo vệ toàn vẹn dữ liệu y tế ở tầng PostgreSQL.
-- Chạy sau schema hiện có; an toàn để chạy lại nhiều lần.

ALTER TABLE family_members ALTER COLUMN family_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_family_members_family_user
  ON family_members (family_id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_health_insurances_member
  ON health_insurances (family_member_id);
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
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_vaccine_schedules') THEN
    ALTER TABLE vaccine_schedules ADD CONSTRAINT chk_vaccine_schedules CHECK (
      dose_order >= 1 AND
      (target_age_months IS NULL OR target_age_months >= 0) AND
      advance_alert_days >= 0 AND
      (recurrence_months IS NULL OR recurrence_months >= 0) AND
      status IN ('upcoming', 'overdue', 'scheduled', 'completed', 'booster')
    );
  END IF;
END $$;
