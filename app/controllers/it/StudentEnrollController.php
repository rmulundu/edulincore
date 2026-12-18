<?php
/**
 * Student Enrollment Controller | EduLinCore School Management Framework
 * Path: app/Controllers/IT/StudentEnrollController.php
 *
 * FIX: Every newly enrolled student now receives an automatic, unique
 * student_id_number (format: YY + school_code + serial, e.g. 260401010001) and a
 * 'Verified' enrollment, so teachers can find the student when entering marks.
 * No database structure changes are required.
 */

if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

header("Cache-Control: no-store, no-cache, must-revalidate, max-age=0");
header("Pragma: no-cache");

if (empty($_SESSION['user_logged_in']) || $_SESSION['user_role'] !== 'school_it') {
    header('Location: ' . BASE_URL . '/auth/school_login');
    exit;
}

$school_id = $_SESSION['school_id'] ?? null;
if (!$school_id) {
    $_SESSION['enroll_error'] = "Critical Error: School context missing.";
    header('Location: ' . BASE_URL . '/it/students/enroll');
    exit;
}

/**
 * Build the next student ID for this school + academic year.
 * Must be called inside an open transaction (uses FOR UPDATE to avoid
 * two simultaneous enrollments receiving the same number).
 */
function generateStudentIdNumber(PDO $db, $school_id, $academic_year) {
    // School code comes from the schools table (e.g. "040101")
    $codeStmt = $db->prepare("SELECT school_code FROM schools WHERE id = ? LIMIT 1");
    $codeStmt->execute([$school_id]);
    $school_code = trim((string)$codeStmt->fetchColumn());

    if ($school_code === '') {
        throw new Exception("School code is missing for this school. Cannot generate student ID.");
    }
    if (ctype_digit($school_code)) {
        $school_code = str_pad($school_code, 6, '0', STR_PAD_LEFT);
    }

    // Format: YY + SCHOOL CODE + SERIAL  (e.g. 26 + 040101 + 0001 = 260401010001)
    $yy     = substr($academic_year, -2);
    $prefix = $yy . $school_code;

    // Highest serial already used with this prefix in this school
    $stmt = $db->prepare("
        SELECT MAX(CAST(SUBSTRING(student_id_number, ?) AS UNSIGNED))
        FROM students
        WHERE school_id = ? AND student_id_number LIKE ?
        FOR UPDATE
    ");
    $stmt->execute([strlen($prefix) + 1, $school_id, $prefix . '%']);
    $max = (int)$stmt->fetchColumn();

    return $prefix . str_pad((string)($max + 1), 4, '0', STR_PAD_LEFT);
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $full_name     = strtoupper(trim($_POST['full_name'] ?? ''));
    $gender        = trim($_POST['gender'] ?? '');
    $dob           = !empty($_POST['dob']) ? trim($_POST['dob']) : null;
    $grade_level   = trim($_POST['grade_level'] ?? '');
    $class_name    = trim($_POST['class_name'] ?? '');
    $academic_year = trim($_POST['academic_year'] ?? date('Y'));

    if (empty($full_name) || empty($gender) || empty($grade_level) || empty($class_name)) {
        $_SESSION['enroll_error'] = "All required fields must be filled out.";
        header('Location: ' . BASE_URL . '/it/students/enroll');
        exit;
    }

    if (!preg_match('/^\d{4}$/', $academic_year)) {
        $academic_year = date('Y');
    }

    $db = null;
    $generated_id = null;
    $saved = false;
    $lastError = '';

    try {
        $db = Database::getConnection();

        // Block accidental double-enrollment (same name + DOB, same year, same school)
        $dup = $db->prepare("
            SELECT s.id FROM students s
            JOIN student_enrollments e ON e.student_id = s.id
            WHERE s.school_id = ? AND s.full_name = ? AND (s.dob <=> ?) AND e.academic_year = ?
            LIMIT 1
        ");
        $dup->execute([$school_id, $full_name, $dob, $academic_year]);
        if ($dup->fetch()) {
            $_SESSION['enroll_error'] = "This student is already enrolled for " . htmlspecialchars($academic_year) . ".";
            header('Location: ' . BASE_URL . '/it/students/enroll');
            exit;
        }

        // Retry a few times in the rare case of a duplicate-ID collision
        for ($attempt = 1; $attempt <= 3 && !$saved; $attempt++) {
            try {
                $db->beginTransaction();

                $generated_id = generateStudentIdNumber($db, $school_id, $academic_year);

                // 1. Core student record (now WITH student_id_number)
                $studentStmt = $db->prepare("
                    INSERT INTO students (student_id_number, school_id, full_name, gender, dob, status, created_at)
                    VALUES (?, ?, ?, ?, ?, 'active', NOW())
                ");
                $studentStmt->execute([$generated_id, $school_id, $full_name, $gender, $dob]);
                $student_id = $db->lastInsertId();

                // 2. Enrollment record (now marked Verified so it is visible to teachers)
                $enrollStmt = $db->prepare("
                    INSERT INTO student_enrollments
                        (student_id, school_id, academic_year, grade_level, class_name, verification_status, enrolled_at)
                    VALUES (?, ?, ?, ?, ?, 'Verified', NOW())
                ");
                $enrollStmt->execute([$student_id, $school_id, $academic_year, $grade_level, $class_name]);

                $db->commit();
                $saved = true;

            } catch (PDOException $e) {
                if ($db->inTransaction()) {
                    $db->rollBack();
                }
                $lastError = $e->getMessage();
                // 23000 = duplicate key; try again with a fresh number, otherwise give up
                if ($e->getCode() !== '23000') {
                    break;
                }
            }
        }

        if ($saved) {
            $_SESSION['enroll_success'] = "Student " . htmlspecialchars($full_name)
                . " has been successfully enrolled. Student ID: " . htmlspecialchars($generated_id);
        } else {
            error_log('Enroll error: ' . $lastError);
            $_SESSION['enroll_error'] = "Could not save the student. Database message: " . $lastError;
        }

    } catch (Exception $e) {
        if ($db && $db->inTransaction()) {
            $db->rollBack();
        }
        $_SESSION['enroll_error'] = "Database Exception: " . $e->getMessage();
    }

    header('Location: ' . BASE_URL . '/it/students/enroll');
    exit;
} else {
    header('Location: ' . BASE_URL . '/it/students/enroll');
    exit;
}