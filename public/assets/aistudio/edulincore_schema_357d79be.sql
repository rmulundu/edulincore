-- =====================================================================
-- EduLinCore database schema (MySQL 8 / MariaDB 10.4+)
-- Built from github.com/rmulundu/edulincore (src/types/index.ts,
-- rbacService.ts, grading.ts). Import with:
--   mysql -u USER -p < edulincore_schema.sql
-- =====================================================================

CREATE DATABASE IF NOT EXISTS edulincore
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE edulincore;

SET FOREIGN_KEY_CHECKS = 0;

-- ---------------------------------------------------------------------
-- 1. GEOGRAPHY
-- ---------------------------------------------------------------------
CREATE TABLE provinces (
  id    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name  VARCHAR(60) NOT NULL UNIQUE
) ENGINE=InnoDB;

CREATE TABLE districts (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  province_id  INT UNSIGNED NOT NULL,
  name         VARCHAR(80) NOT NULL,
  UNIQUE KEY uq_district (province_id, name),
  CONSTRAINT fk_district_province FOREIGN KEY (province_id) REFERENCES provinces(id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. ROLES & PERMISSIONS (RBAC)  -- mirrors ROLE_DEFINITIONS
-- ---------------------------------------------------------------------
CREATE TABLE roles (
  code         VARCHAR(30)  PRIMARY KEY,        -- system_admin, teacher, ...
  label        VARCHAR(80)  NOT NULL,
  short_label  VARCHAR(40)  NOT NULL,
  scope        VARCHAR(150) NOT NULL,
  description  TEXT
) ENGINE=InnoDB;

CREATE TABLE permissions (
  code         VARCHAR(40) PRIMARY KEY,         -- enter_grades, moderate_exams, ...
  description  VARCHAR(150)
) ENGINE=InnoDB;

CREATE TABLE role_permissions (
  role_code        VARCHAR(30) NOT NULL,
  permission_code  VARCHAR(40) NOT NULL,
  PRIMARY KEY (role_code, permission_code),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_code) REFERENCES roles(code) ON DELETE CASCADE,
  CONSTRAINT fk_rp_perm FOREIGN KEY (permission_code) REFERENCES permissions(code) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. PLATFORM SETTINGS
-- ---------------------------------------------------------------------
CREATE TABLE academic_calendar (
  id                      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  academic_year           VARCHAR(9)  NOT NULL,                 -- e.g. 2026
  current_term            ENUM('Term 1','Term 2','Term 3') NOT NULL,
  term_start_date         DATE NOT NULL,
  term_end_date           DATE NOT NULL,
  marks_entry_deadline    DATE NOT NULL,
  moderation_window_open  TINYINT(1) NOT NULL DEFAULT 0,
  results_published       TINYINT(1) NOT NULL DEFAULT 0,
  auto_backup_schedule    ENUM('off','daily','weekly') NOT NULL DEFAULT 'off',
  last_auto_backup_at     DATETIME NULL,
  is_current              TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uq_year_term (academic_year, current_term)
) ENGINE=InnoDB;

CREATE TABLE pricing_plans (
  id    TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name  VARCHAR(40) NOT NULL UNIQUE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. SCHOOLS
-- ---------------------------------------------------------------------
CREATE TABLE schools (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code              VARCHAR(20)  NOT NULL UNIQUE,
  name              VARCHAR(150) NOT NULL,
  level             ENUM('Primary','Secondary','Combined') NOT NULL,
  district_id       INT UNSIGNED NOT NULL,
  pricing_plan_id   TINYINT UNSIGNED NULL,
  payment_status    ENUM('Paid','Partially Paid','Unpaid') NOT NULL DEFAULT 'Unpaid',
  compliance_score  TINYINT UNSIGNED NOT NULL DEFAULT 0,
  grade_setup_done  TINYINT(1) NOT NULL DEFAULT 0,
  last_sync_at      DATETIME NULL,
  sync_status       ENUM('Synced','Pending Queue','Attention') NOT NULL DEFAULT 'Pending Queue',
  is_suspended      TINYINT(1) NOT NULL DEFAULT 0,
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_school_district (district_id),
  CONSTRAINT fk_school_district FOREIGN KEY (district_id) REFERENCES districts(id),
  CONSTRAINT fk_school_plan FOREIGN KEY (pricing_plan_id) REFERENCES pricing_plans(id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5. USERS
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id                    CHAR(36) PRIMARY KEY,              -- UUID (app uses string ids)
  email                 VARCHAR(150) NOT NULL UNIQUE,
  password_hash         VARCHAR(255) NOT NULL,             -- NEW: needed once login is server-side
  full_name             VARCHAR(150) NOT NULL,
  role_code             VARCHAR(30)  NOT NULL,
  school_id             INT UNSIGNED NULL,                 -- school_it, teacher, student
  province_id           INT UNSIGNED NULL,                 -- provincial_officer
  district_id           INT UNSIGNED NULL,                 -- debs_officer
  level_focus           ENUM('primary','secondary') NULL,
  phone_number          VARCHAR(25) NULL,
  must_change_password  TINYINT(1) NOT NULL DEFAULT 0,
  active                TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at         DATETIME NULL,
  created_at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_role (role_code),
  INDEX idx_user_school (school_id),
  CONSTRAINT fk_user_role     FOREIGN KEY (role_code)   REFERENCES roles(code),
  CONSTRAINT fk_user_school   FOREIGN KEY (school_id)   REFERENCES schools(id) ON DELETE SET NULL,
  CONSTRAINT fk_user_province FOREIGN KEY (province_id) REFERENCES provinces(id),
  CONSTRAINT fk_user_district FOREIGN KEY (district_id) REFERENCES districts(id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 6. ACADEMIC STRUCTURE
-- ---------------------------------------------------------------------
CREATE TABLE subjects (
  id    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name  VARCHAR(100) NOT NULL UNIQUE
) ENGINE=InnoDB;

CREATE TABLE class_mappings (
  id                CHAR(36) PRIMARY KEY,
  school_id         INT UNSIGNED NOT NULL,
  track             ENUM('primary','secondary') NOT NULL,
  grade_level       VARCHAR(20) NOT NULL,                  -- 'GRADE 7', 'FORM 1'
  class_name        VARCHAR(50) NOT NULL,                  -- 'BLUE'
  class_teacher_id  CHAR(36) NULL,
  UNIQUE KEY uq_class (school_id, grade_level, class_name),
  CONSTRAINT fk_cm_school  FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE,
  CONSTRAINT fk_cm_teacher FOREIGN KEY (class_teacher_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE class_subjects (                              -- ClassMapping.subjects[]
  class_id    CHAR(36) NOT NULL,
  subject_id  INT UNSIGNED NOT NULL,
  PRIMARY KEY (class_id, subject_id),
  CONSTRAINT fk_cs_class   FOREIGN KEY (class_id)   REFERENCES class_mappings(id) ON DELETE CASCADE,
  CONSTRAINT fk_cs_subject FOREIGN KEY (subject_id) REFERENCES subjects(id)
) ENGINE=InnoDB;

CREATE TABLE teacher_assignments (
  id          CHAR(36) PRIMARY KEY,
  teacher_id  CHAR(36) NOT NULL,
  class_id    CHAR(36) NOT NULL,
  subject_id  INT UNSIGNED NOT NULL,
  is_hod      TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_assign (teacher_id, class_id, subject_id),
  CONSTRAINT fk_ta_teacher FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ta_class   FOREIGN KEY (class_id)   REFERENCES class_mappings(id) ON DELETE CASCADE,
  CONSTRAINT fk_ta_subject FOREIGN KEY (subject_id) REFERENCES subjects(id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 7. STUDENTS & PARENTS
-- ---------------------------------------------------------------------
CREATE TABLE students (
  id               CHAR(36) PRIMARY KEY,
  student_number   VARCHAR(30) NOT NULL UNIQUE,
  user_id          CHAR(36) NULL UNIQUE,                   -- student portal login (UserAccount.studentId)
  full_name        VARCHAR(150) NOT NULL,
  gender           ENUM('Male','Female') NOT NULL,
  school_id        INT UNSIGNED NOT NULL,
  class_id         CHAR(36) NOT NULL,                      -- gives track, grade_level, class_name
  days_present     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  days_total       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  attendance_rate  DECIMAL(5,2) GENERATED ALWAYS AS
                     (IF(days_total = 0, 0, ROUND(days_present * 100 / days_total, 2))) STORED,
  conduct_rating   ENUM('Exemplary','Good','Satisfactory','Needs Review') NOT NULL DEFAULT 'Good',
  fee_status       ENUM('Cleared','Partial Balance','Balance Due') NOT NULL DEFAULT 'Balance Due',
  fee_balance_zmw  DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  active           TINYINT(1) NOT NULL DEFAULT 1,
  created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_student_school (school_id),
  INDEX idx_student_class (class_id),
  CONSTRAINT fk_st_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE,
  CONSTRAINT fk_st_class  FOREIGN KEY (class_id)  REFERENCES class_mappings(id),
  CONSTRAINT fk_st_user   FOREIGN KEY (user_id)   REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE parent_students (                             -- UserAccount.childrenIds[] / parentId
  parent_user_id  CHAR(36) NOT NULL,
  student_id      CHAR(36) NOT NULL,
  relationship    VARCHAR(30) NULL,
  PRIMARY KEY (parent_user_id, student_id),
  CONSTRAINT fk_ps_parent  FOREIGN KEY (parent_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_ps_student FOREIGN KEY (student_id)     REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 8. GRADING
-- ---------------------------------------------------------------------
CREATE TABLE grading_bands (                               -- CBC / OBC / Primary scales
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  scale        ENUM('primary','cbc_secondary','obc_secondary') NOT NULL,
  min_score    TINYINT UNSIGNED NOT NULL,
  max_score    TINYINT UNSIGNED NOT NULL,
  grade_code   VARCHAR(2) NOT NULL,
  description  VARCHAR(40) NOT NULL,
  gpa_points   DECIMAL(2,1) NOT NULL,
  passed       TINYINT(1) NOT NULL,
  UNIQUE KEY uq_band (scale, grade_code)
) ENGINE=InnoDB;

CREATE TABLE marks (
  id             CHAR(36) PRIMARY KEY,
  student_id     CHAR(36) NOT NULL,
  school_id      INT UNSIGNED NOT NULL,
  subject_id     INT UNSIGNED NOT NULL,
  academic_year  VARCHAR(9) NOT NULL,
  term           ENUM('Term 1','Term 2','Term 3') NOT NULL,
  ca1            TINYINT UNSIGNED NOT NULL DEFAULT 0,
  ca2            TINYINT UNSIGNED NOT NULL DEFAULT 0,
  exam_score     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  final_score    TINYINT UNSIGNED NOT NULL DEFAULT 0,      -- primary 20/20/60, secondary 15/15/70
  grade_code     VARCHAR(2) NOT NULL,
  grade_label    VARCHAR(40) NOT NULL,
  gpa_points     DECIMAL(2,1) NOT NULL DEFAULT 0.0,
  teacher_remark VARCHAR(255) NULL,
  updated_by     CHAR(36) NULL,
  updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_mark (student_id, subject_id, academic_year, term),
  INDEX idx_mark_school_term (school_id, academic_year, term),
  CONSTRAINT chk_ca1  CHECK (ca1 <= 100),
  CONSTRAINT chk_ca2  CHECK (ca2 <= 100),
  CONSTRAINT chk_exam CHECK (exam_score <= 100),
  CONSTRAINT chk_final CHECK (final_score <= 100),
  CONSTRAINT fk_mk_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  CONSTRAINT fk_mk_school  FOREIGN KEY (school_id)  REFERENCES schools(id)  ON DELETE CASCADE,
  CONSTRAINT fk_mk_subject FOREIGN KEY (subject_id) REFERENCES subjects(id),
  CONSTRAINT fk_mk_user    FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 9. MODERATION & EXAM STATISTICS (DEBS / Provincial analytics)
-- ---------------------------------------------------------------------
CREATE TABLE moderation_submissions (
  id               CHAR(36) PRIMARY KEY,
  school_id        INT UNSIGNED NOT NULL,
  track            ENUM('primary','secondary') NOT NULL,
  grade_level      VARCHAR(20) NOT NULL,
  term             ENUM('Term 1','Term 2','Term 3') NOT NULL,
  candidates_count INT UNSIGNED NOT NULL DEFAULT 0,
  pass_rate        DECIMAL(5,2) NOT NULL DEFAULT 0,
  mean_score       DECIMAL(5,2) NOT NULL DEFAULT 0,
  submitted_by     CHAR(36) NULL,
  submitted_at     DATETIME NOT NULL,
  status           ENUM('Pending Review','Approved','Returned for Correction') NOT NULL DEFAULT 'Pending Review',
  moderator_note   TEXT NULL,
  reviewed_by      CHAR(36) NULL,
  INDEX idx_mod_status (status),
  CONSTRAINT fk_mod_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE,
  CONSTRAINT fk_mod_by     FOREIGN KEY (submitted_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_mod_rev    FOREIGN KEY (reviewed_by)  REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE school_exam_stats (
  id            CHAR(36) PRIMARY KEY,
  school_id     INT UNSIGNED NOT NULL,
  track         ENUM('primary','secondary') NOT NULL,
  grade_level   VARCHAR(20) NOT NULL,
  academic_year VARCHAR(9) NOT NULL,
  term          ENUM('Term 1','Term 2','Term 3') NOT NULL,
  entered_boys  INT UNSIGNED NOT NULL DEFAULT 0,
  entered_girls INT UNSIGNED NOT NULL DEFAULT 0,
  sat_boys      INT UNSIGNED NOT NULL DEFAULT 0,
  sat_girls     INT UNSIGNED NOT NULL DEFAULT 0,
  absent_boys   INT UNSIGNED NOT NULL DEFAULT 0,
  absent_girls  INT UNSIGNED NOT NULL DEFAULT 0,
  passed_boys   INT UNSIGNED NOT NULL DEFAULT 0,
  passed_girls  INT UNSIGNED NOT NULL DEFAULT 0,
  distinctions  INT UNSIGNED NOT NULL DEFAULT 0,
  merits        INT UNSIGNED NOT NULL DEFAULT 0,
  credits       INT UNSIGNED NOT NULL DEFAULT 0,
  passes        INT UNSIGNED NOT NULL DEFAULT 0,
  fails         INT UNSIGNED NOT NULL DEFAULT 0,
  mean_score    DECIMAL(5,2) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_ses (school_id, grade_level, academic_year, term),
  CONSTRAINT fk_ses_school FOREIGN KEY (school_id) REFERENCES schools(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE subject_exam_stats (
  id            CHAR(36) PRIMARY KEY,
  school_id     INT UNSIGNED NOT NULL,
  subject_id    INT UNSIGNED NOT NULL,
  track         ENUM('primary','secondary') NOT NULL,
  academic_year VARCHAR(9) NOT NULL,
  term          ENUM('Term 1','Term 2','Term 3') NOT NULL,
  entered_boys  INT UNSIGNED NOT NULL DEFAULT 0,
  entered_girls INT UNSIGNED NOT NULL DEFAULT 0,
  sat_boys      INT UNSIGNED NOT NULL DEFAULT 0,
  sat_girls     INT UNSIGNED NOT NULL DEFAULT 0,
  passed_boys   INT UNSIGNED NOT NULL DEFAULT 0,
  passed_girls  INT UNSIGNED NOT NULL DEFAULT 0,
  distinctions  INT UNSIGNED NOT NULL DEFAULT 0,
  merits        INT UNSIGNED NOT NULL DEFAULT 0,
  credits       INT UNSIGNED NOT NULL DEFAULT 0,
  passes        INT UNSIGNED NOT NULL DEFAULT 0,
  fails         INT UNSIGNED NOT NULL DEFAULT 0,
  mean_score    DECIMAL(5,2) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_sbs (school_id, subject_id, track, academic_year, term),
  CONSTRAINT fk_sbs_school  FOREIGN KEY (school_id)  REFERENCES schools(id) ON DELETE CASCADE,
  CONSTRAINT fk_sbs_subject FOREIGN KEY (subject_id) REFERENCES subjects(id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 10. MESSAGING, AUDIT, BACKUPS
-- ---------------------------------------------------------------------
CREATE TABLE parent_messages (
  id            CHAR(36) PRIMARY KEY,
  parent_id     CHAR(36) NOT NULL,
  teacher_id    CHAR(36) NOT NULL,
  student_id    CHAR(36) NOT NULL,
  sender_role   ENUM('parent','teacher') NOT NULL,
  body          TEXT NOT NULL,
  sent_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_read       TINYINT(1) NOT NULL DEFAULT 0,
  INDEX idx_msg_thread (parent_id, teacher_id, student_id, sent_at),
  CONSTRAINT fk_msg_parent  FOREIGN KEY (parent_id)  REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_msg_teacher FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_msg_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE audit_logs (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actor_id    CHAR(36) NULL,
  actor_name  VARCHAR(150) NOT NULL,                       -- kept even if user is deleted
  actor_role  VARCHAR(30)  NOT NULL,
  action      VARCHAR(100) NOT NULL,
  target      VARCHAR(200) NULL,
  details     TEXT NULL,
  severity    ENUM('info','warning','critical') NOT NULL DEFAULT 'info',
  INDEX idx_audit_time (created_at),
  INDEX idx_audit_sev (severity),
  CONSTRAINT fk_audit_user FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE backups (
  id              CHAR(36) PRIMARY KEY,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by      CHAR(36) NULL,
  scope           ENUM('global','school') NOT NULL,
  school_id       INT UNSIGNED NULL,
  label           VARCHAR(150) NOT NULL,
  type            ENUM('manual','scheduled') NOT NULL DEFAULT 'manual',
  checksum        VARCHAR(128) NOT NULL,
  count_schools   INT UNSIGNED NOT NULL DEFAULT 0,
  count_users     INT UNSIGNED NOT NULL DEFAULT 0,
  count_students  INT UNSIGNED NOT NULL DEFAULT 0,
  count_marks     INT UNSIGNED NOT NULL DEFAULT 0,
  count_audit     INT UNSIGNED NOT NULL DEFAULT 0,
  payload_json    LONGTEXT NOT NULL,
  CONSTRAINT fk_bk_user   FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_bk_school FOREIGN KEY (school_id)  REFERENCES schools(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Login throttling (used by the PHP backend)
CREATE TABLE login_attempts (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email       VARCHAR(150) NOT NULL,
  ip_address  VARCHAR(45)  NOT NULL,
  attempted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_la_email (email, attempted_at),
  INDEX idx_la_ip (ip_address, attempted_at)
) ENGINE=InnoDB;

SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------
-- 11. VIEWS (replace the stored studentCount / teacherCount fields)
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_school_counts AS
SELECT s.id AS school_id, s.code, s.name,
       (SELECT COUNT(*) FROM students st WHERE st.school_id = s.id AND st.active = 1) AS student_count,
       (SELECT COUNT(*) FROM users u WHERE u.school_id = s.id AND u.role_code = 'teacher' AND u.active = 1) AS teacher_count
FROM schools s;

-- ---------------------------------------------------------------------
-- 12. REFERENCE DATA
-- ---------------------------------------------------------------------
INSERT INTO roles (code,label,short_label,scope,description) VALUES
('system_admin','System Administrator','System Admin','National / Platform-Wide','Global configuration, RBAC policies, audit logs, academic calendar, and disaster recovery.'),
('provincial_officer','Provincial Education Officer','Provincial HQ','Province Level','Macro-level analytics across districts, pass-rate leaderboards, compliance, and bulk exports.'),
('debs_officer','District Education Board (DEBS)','DEBS Office','District Level','District school tracking, exam moderation approvals, teacher oversight, and summary exports.'),
('school_it','School IT & Examinations Officer','School IT','School Level (Primary & Secondary)','User provisioning, bulk CSV onboarding, class/subject mapping, sync triage, and school backups.'),
('teacher','Class / Subject Teacher','Teacher','Primary & Secondary','Fast offline-first gradebook entry, bulk mark import, continuous assessment, and remarks.'),
('student','Student Portal','Student','Learner Self-Service','Term-by-term results, official PDF slips, trend charts, and subject analytics.'),
('parent','Parents & Guardians Portal','Parents','Family & Guardian View','Multi-child switcher, result alerts, attendance & conduct, fee clearance, and teacher chat.');

INSERT INTO permissions (code) VALUES
('manage_global_config'),('manage_rbac'),('view_audit_logs'),('manage_calendar'),
('backup_restore_global'),('backup_restore_school'),('view_province_analytics'),
('export_province_reports'),('view_district_analytics'),('moderate_exams'),
('manage_school_users'),('bulk_onboard_csv'),('manage_class_mapping'),('enter_grades'),
('bulk_upload_grades'),('view_own_results'),('download_result_slip'),
('view_children_results'),('message_teachers');

INSERT INTO role_permissions (role_code, permission_code) VALUES
('system_admin','manage_global_config'),('system_admin','manage_rbac'),('system_admin','view_audit_logs'),
('system_admin','manage_calendar'),('system_admin','backup_restore_global'),
('system_admin','view_province_analytics'),('system_admin','view_district_analytics'),
('provincial_officer','view_province_analytics'),('provincial_officer','export_province_reports'),
('provincial_officer','view_district_analytics'),
('debs_officer','view_district_analytics'),('debs_officer','moderate_exams'),
('school_it','manage_school_users'),('school_it','bulk_onboard_csv'),
('school_it','manage_class_mapping'),('school_it','backup_restore_school'),
('teacher','enter_grades'),('teacher','bulk_upload_grades'),('teacher','message_teachers'),
('student','view_own_results'),('student','download_result_slip'),
('parent','view_children_results'),('parent','download_result_slip'),('parent','message_teachers');

INSERT INTO pricing_plans (name) VALUES ('Starter Promotion'),('First Plan'),('Premium'),('Annual Plan');

INSERT INTO grading_bands (scale,min_score,max_score,grade_code,description,gpa_points,passed) VALUES
('primary',75,100,'1','Distinction',4.0,1),('primary',60,74,'2','Merit',3.3,1),
('primary',50,59,'3','Credit',2.7,1),('primary',40,49,'4','Pass',2.0,1),
('primary',0,39,'F','Unsatisfactory',0.5,0),
('cbc_secondary',70,100,'1','Outstanding',4.0,1),('cbc_secondary',60,69,'2','Advanced',3.3,1),
('cbc_secondary',50,59,'3','Basic',2.6,1),('cbc_secondary',40,49,'4','Satisfactory',2.0,1),
('cbc_secondary',0,39,'5','Unsatisfactory',0.0,0),
('obc_secondary',75,100,'1','Distinction',4.0,1),('obc_secondary',70,74,'2','Distinction',3.8,1),
('obc_secondary',65,69,'3','Merit',3.5,1),('obc_secondary',60,64,'4','Merit',3.1,1),
('obc_secondary',55,59,'5','Credit',2.7,1),('obc_secondary',50,54,'6','Credit',2.3,1),
('obc_secondary',45,49,'7','Satisfactory (Pass)',1.8,1),('obc_secondary',40,44,'8','Satisfactory (Pass)',1.3,1),
('obc_secondary',0,39,'9','Unsatisfactory (Fail)',0.0,0);

INSERT INTO provinces (name) VALUES
('Central'),('Copperbelt'),('Eastern'),('Luapula'),('Lusaka'),
('Muchinga'),('Northern'),('North-Western'),('Southern'),('Western');
