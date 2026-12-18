<?php
// app/views/it/teachers/assignments.php — Teacher Assignments View
require_once APP_PATH . '/controllers/it/TeacherAssignmentController.php';

$selected_teacher_id = (int) ($selected_teacher_id ?? 0);
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Teacher Assignments | IT Officer Portal - EduLinCore</title>

    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="preconnect" href="https://cdnjs.cloudflare.com">

    <script>
        window.addEventListener('pageshow', function (event) {
            if (event.persisted) window.location.reload();
        });
    </script>

    <script src="https://cdn.tailwindcss.com"></script>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css">
    <script src="https://cdn.jsdelivr.net/npm/sweetalert2@11"></script>

    <link rel="stylesheet" href="<?= rtrim(BASE_URL, '/') ?>/public/assets/css/it_portal.css">

    <style>
        body {
            font-family: 'Plus Jakarta Sans', sans-serif;
            background: #f8fafc;
            color: #0f172a;
        }

        input[type="checkbox"]:checked + label {
            background: #0ea5e9 !important;
            color: #ffffff !important;
            border-color: #0ea5e9 !important;
            box-shadow: 0 4px 12px rgba(14, 165, 233, 0.15);
        }

        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: #f8fafc; }
        ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 4px; }
        ::-webkit-scrollbar-thumb:hover { background: #94a3b8; }

        @media (max-width: 1024px) {
            aside { transform: translateX(-100%); transition: transform 0.3s ease; }
            aside.mobile-open { transform: translateX(0); }
            .main-content-wrapper { margin-left: 0 !important; }
        }

        /* Modern Step Wizard */
        .step-circle {
            width: 32px; height: 32px; border-radius: 9999px;
            display: flex; align-items: center; justify-content: center;
            font-weight: 700; font-size: 12px;
            background: #e2e8f0; color: #64748b;
            transition: all .2s ease;
            flex-shrink: 0;
        }
        .step-circle.active {
            background: #0ea5e9; color: #ffffff;
            box-shadow: 0 0 0 4px rgba(14, 165, 233, 0.15);
        }
        .step-circle.completed {
            background: #10b981; color: #ffffff;
        }
        .step-line { flex: 1; height: 2px; background: #e2e8f0; margin: 0 12px; transition: background .2s ease; }
        .step-line.completed { background: #10b981; }
        .step-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: #64748b; }
        .step-label.active { color: #0ea5e9; }
        .wizard-step.hidden { display: none; }
    </style>
</head>
<body class="bg-[#f8fafc]">

<aside id="sidebar" class="w-[270px] bg-white border-r border-slate-200 fixed top-0 left-0 h-screen flex flex-col z-50 shadow-sm overflow-y-auto">
    <div class="p-6 border-b border-slate-100 flex items-center justify-between">
        <span class="text-lg font-extrabold tracking-tight text-slate-900">EduLin<span class="text-[#0ea5e9]">C</span>ore</span>
        <button type="button" onclick="toggleMobileMenu()" class="lg:hidden text-slate-400 hover:text-slate-600"><i class="fa-solid fa-xmark text-lg"></i></button>
    </div>

    <div class="p-3 mx-4 my-4 bg-slate-50 rounded-xl border border-slate-100 flex items-center gap-3">
        <div class="w-9 h-9 bg-[#0ea5e9] text-white rounded-lg flex items-center justify-center font-bold text-xs">
            <?= htmlspecialchars(substr($username ?? 'IT', 0, 1)) ?>
        </div>
        <div class="overflow-hidden">
            <div class="font-bold text-xs text-slate-800 truncate"><?= htmlspecialchars($username ?? 'IT Officer') ?></div>
            <div class="text-[10px] text-slate-400 font-bold uppercase tracking-wider">School IT Officer</div>
        </div>
    </div>

    <nav class="px-3 space-y-1 flex-1 pb-6 text-xs font-medium">
        <a href="<?= BASE_URL ?>/it/dashboard" class="flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition">
            <i class="fa-solid fa-house w-4 text-center"></i> Dashboard
        </a>

        <div class="nav-group active">
            <div class="flex items-center justify-between px-3.5 py-2.5 rounded-lg text-slate-900 bg-slate-100 font-semibold cursor-pointer transition" onclick="toggleSubMenu(this)">
                <div class="flex items-center gap-3"><i class="fa-solid fa-chalkboard-user w-4 text-center text-[#0ea5e9]"></i> Teachers</div>
                <i class="fa-solid fa-chevron-down text-[10px] text-slate-400"></i>
            </div>
            <div class="pl-7 space-y-1 mt-1 block">
                <a href="<?= BASE_URL ?>/it/teachers/register" class="block px-3 py-2 rounded-lg text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition">Add New Teacher</a>
                <a href="<?= BASE_URL ?>/it/teachers" class="block px-3 py-2 rounded-lg text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition">Manage Teachers</a>
                <a href="<?= BASE_URL ?>/it/teachers/assignments" class="block px-3 py-2 rounded-lg text-slate-900 bg-white font-bold shadow-sm border border-slate-200/60 transition">Define Assignment</a>
            </div>
        </div>

        <div class="pt-4 mt-4 border-t border-slate-100">
            <a href="<?= BASE_URL ?>/auth/logout" class="flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-rose-600 hover:bg-rose-50 transition">
                <i class="fa-solid fa-power-off w-4 text-center"></i> Secure Logout
            </a>
        </div>
    </nav>
</aside>

<div class="main-content-wrapper ml-[270px] flex flex-col min-h-screen">
    <!-- Top Bar -->
    <header class="bg-white border-b border-slate-200 px-6 py-3.5 flex justify-between items-center sticky top-0 z-30 shadow-xs">
        <div class="flex items-center gap-3">
            <button type="button" onclick="toggleMobileMenu()" class="lg:hidden text-slate-500"><i class="fa-solid fa-bars text-lg"></i></button>
            <div class="text-xs font-semibold text-slate-500">
                <a href="<?= BASE_URL ?>/it/dashboard" class="hover:text-slate-800">Dashboard</a>
                <span class="mx-2 text-slate-300">/</span>
                <span class="text-slate-800 font-bold">Teacher Assignments</span>
            </div>
        </div>
    </header>

    <div class="p-6 lg:p-8 flex-1">
        <main class="max-w-5xl mx-auto space-y-6">

            <!-- Teacher Selection Card -->
            <div class="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div class="w-full sm:w-1/2">
                    <label for="teacherSelect" class="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">Target Teacher</label>
                    <select id="teacherSelect" onchange="location.href='?teacher_id='+this.value" class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800 outline-none text-xs transition focus:border-[#0ea5e9] focus:bg-white">
                        <option value="">-- Select Teacher --</option>
                        <?php if (!empty($teachers)): ?>
                            <?php foreach ($teachers as$t): ?>
                                <option value="<?= (int) $t['id'] ?>" <?= $selected_teacher_id === (int) $t['id'] ? 'selected' : '' ?>><?= htmlspecialchars($t['full_name']) ?></option>
                            <?php endforeach; ?>
                        <?php endif; ?>
                    </select>
                </div>

                <?php if ($selected_teacher_id): ?>
                <div class="flex items-center gap-2 pt-2 sm:pt-0">
                    <button type="button" id="toggleModeBtn" onclick="AssignmentWizard.toggleAddingMode()" class="flex-1 sm:flex-none bg-[#0ea5e9] text-white px-4 py-2.5 rounded-xl font-bold text-xs hover:bg-sky-600 transition shadow-xs flex items-center justify-center gap-2">
                        <i class="fa-solid fa-plus"></i> <span id="toggleBtnText">Add Assignment</span>
                    </button>
                    <button type="button" onclick="AssignmentWizard.confirmCancelSession()" class="px-3.5 py-2.5 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-600 text-slate-600 text-xs font-bold transition" title="Reset Session">
                        <i class="fa-solid fa-rotate-right"></i>
                    </button>
                </div>
                <?php endif; ?>
            </div>

            <?php if ($selected_teacher_id): ?>

            <!-- Existing Assignments Grid -->
            <?php if (!empty($current_summary)): ?>
            <div>
                <h3 class="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Current Active Workloads</h3>
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3" id="assignmentSummary">
                    <?php foreach ($current_summary as$row): ?>
                        <div class="p-4 bg-white border border-slate-200 rounded-xl flex justify-between items-center shadow-xs">
                            <div>
                                <p class="text-xs font-bold text-slate-800 uppercase"><?= htmlspecialchars($row['subject_name'] ?? 'Subject') ?></p>
                                <p class="text-[11px] font-medium text-slate-500 mt-0.5"><?= htmlspecialchars($row['grade_level'] ?? '') ?> &bull; <?= htmlspecialchars($row['class_name'] ?? '') ?></p>
                            </div>
                            <button type="button"
                                    onclick="AssignmentWizard.confirmAssignmentDelete(<?= (int) $row['id'] ?>)"
                                    class="w-8 h-8 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center transition"
                                    title="Delete assignment">
                                <i class="fa-solid fa-trash-can text-xs"></i>
                            </button>
                        </div>
                    <?php endforeach; ?>
                </div>
            </div>
            <?php endif; ?>

            <!-- Interactive Assignment Wizard (Hidden by default) -->
            <form method="POST" id="assignmentForm" class="hidden bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
                <input type="hidden" name="teacher_id" value="<?= $selected_teacher_id ?>">

                <!-- Step Indicator -->
                <div class="max-w-md mx-auto" id="stepIndicator">
                    <div class="flex items-center">
                        <div class="flex items-center flex-1">
                            <div class="step-circle" data-circle="1">1</div>
                            <div class="step-line" data-line="1"></div>
                        </div>
                        <div class="flex items-center flex-1">
                            <div class="step-circle" data-circle="2">2</div>
                            <div class="step-line" data-line="2"></div>
                        </div>
                        <div class="flex items-center flex-1">
                            <div class="step-circle" data-circle="3">3</div>
                            <div class="step-line" data-line="3"></div>
                        </div>
                        <div class="flex items-center">
                            <div class="step-circle" data-circle="4">4</div>
                        </div>
                    </div>
                </div>

                <!-- Wizard Steps Container -->
                <div class="max-w-xl mx-auto pt-2">
                    <!-- Step 1 -->
                    <div class="wizard-step space-y-3" data-step="1">
                        <h4 class="text-xs font-bold text-slate-700 uppercase tracking-wider">1. Select Grade Level</h4>
                        <div class="grid grid-cols-2 gap-2">
                            <?php if (!empty($grades)): ?>
                                <?php foreach ($grades as $i =>$g): ?>
                                    <input type="checkbox" name="grades[]" value="<?= htmlspecialchars($g['grade_name']) ?>" id="g_<?= $i ?>" class="hidden">
                                    <label for="g_<?= $i ?>" class="block px-4 py-3 border border-slate-200 bg-slate-50 rounded-xl text-xs font-bold text-slate-700 cursor-pointer hover:bg-slate-100 transition text-center"><?= htmlspecialchars($g['grade_name']) ?></label>
                                <?php endforeach; ?>
                            <?php endif; ?>
                        </div>
                    </div>

                    <!-- Step 2 -->
                    <div class="wizard-step hidden space-y-3" data-step="2">
                        <h4 class="text-xs font-bold text-slate-700 uppercase tracking-wider">2. Select Classroom</h4>
                        <div class="grid grid-cols-2 gap-2">
                            <?php if (!empty($classes)): ?>
                                <?php foreach ($classes as $i =>$c): ?>
                                    <input type="checkbox" name="classes[]" value="<?= htmlspecialchars($c['class_name']) ?>" id="c_<?= $i ?>" class="hidden">
                                    <label for="c_<?= $i ?>" class="block text-center py-3 border border-slate-200 bg-slate-50 rounded-xl text-xs font-bold text-slate-700 cursor-pointer hover:bg-slate-100 transition"><?= htmlspecialchars($c['class_name']) ?></label>
                                <?php endforeach; ?>
                            <?php endif; ?>
                        </div>
                    </div>

                    <!-- Step 3 -->
                    <div class="wizard-step hidden space-y-3" data-step="3">
                        <h4 class="text-xs font-bold text-slate-700 uppercase tracking-wider">3. Select Subject(s)</h4>
                        <div class="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                            <?php if (!empty($subjects)): ?>
                                <?php foreach ($subjects as$s): ?>
                                    <input type="checkbox" name="subject_ids[]" value="<?= (int) $s['id'] ?>" id="s_<?= (int) $s['id'] ?>" class="hidden">
                                    <label for="s_<?= (int) $s['id'] ?>" class="block px-4 py-3 border border-slate-200 bg-slate-50 rounded-xl text-xs font-bold text-slate-700 cursor-pointer hover:bg-slate-100 transition"><?= htmlspecialchars($s['subject_name']) ?></label>
                                <?php endforeach; ?>
                            <?php endif; ?>
                        </div>
                    </div>

                    <!-- Step 4 -->
                    <div class="wizard-step hidden space-y-4" data-step="4">
                        <h4 class="text-xs font-bold text-slate-700 uppercase tracking-wider">4. Review & Confirm</h4>
                        <div class="space-y-2.5 text-xs">
                            <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl flex justify-between">
                                <span class="font-bold text-slate-400 uppercase text-[10px]">Grades</span>
                                <span class="font-semibold text-slate-800" id="reviewGrades">None</span>
                            </div>
                            <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl flex justify-between">
                                <span class="font-bold text-slate-400 uppercase text-[10px]">Classes</span>
                                <span class="font-semibold text-slate-800" id="reviewClasses">None</span>
                            </div>
                            <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl flex justify-between">
                                <span class="font-bold text-slate-400 uppercase text-[10px]">Subjects</span>
                                <span class="font-semibold text-slate-800" id="reviewSubjects">None</span>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Wizard Actions -->
                <div class="max-w-xl mx-auto flex items-center justify-between pt-4 border-t border-slate-100">
                    <button type="button" id="btnBack" onclick="AssignmentWizard.prevStep()" class="hidden px-4 py-2 rounded-xl bg-slate-100 text-slate-600 font-bold text-xs hover:bg-slate-200 transition">
                        <i class="fa-solid fa-arrow-left mr-1"></i> Back
                    </button>
                    <div class="ml-auto flex gap-2">
                        <button type="button" id="btnNext" onclick="AssignmentWizard.nextStep()" class="px-5 py-2 rounded-xl bg-[#0ea5e9] text-white font-bold text-xs hover:bg-sky-600 transition shadow-xs">
                            Next <i class="fa-solid fa-arrow-right ml-1"></i>
                        </button>
                        <button type="submit" name="action_add" id="btnAddToList" class="hidden px-5 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs hover:bg-emerald-700 transition shadow-xs">
                            <i class="fa-solid fa-check mr-1"></i> Save Assignment
                        </button>
                    </div>
                </div>
            </form>

            <?php endif; ?>
        </main>
    </div>

    <footer class="py-4 text-center text-[11px] text-slate-400 border-t border-slate-200 bg-white mt-auto">
        <span>&copy; 2026 EduLinCore School Management Framework. All rights reserved.</span>
    </footer>
</div>

<script>
    function toggleMobileMenu() {
        document.getElementById('sidebar').classList.toggle('mobile-open');
    }

    function toggleSubMenu(element) {
        const parentGroup = element.closest('.nav-group');
        const submenu = parentGroup.querySelector('div.pl-7');
        if (submenu) submenu.classList.toggle('hidden');
    }

    <?php if (!empty($message)): ?>
    Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: <?= json_encode($message) ?>,
        showConfirmButton: false,
        timer: 3000,
        timerProgressBar: true
    });
    <?php endif; ?>

    const AssignmentWizard = (function () {
        const TOTAL_STEPS = 4;
        let currentStep = 1;
        let isAdding = false;

        const els = {
            back: document.getElementById('btnBack'),
            next: document.getElementById('btnNext'),
            save: document.getElementById('btnAddToList'),
            form: document.getElementById('assignmentForm'),
            toggleBtnText: document.getElementById('toggleBtnText')
        };

        function toggleAddingMode() {
            isAdding = !isAdding;
            if (els.form) els.form.classList.toggle('hidden', !isAdding);
            if (els.toggleBtnText) {
                els.toggleBtnText.textContent = isAdding ? 'Cancel Adding' : 'Add Assignment';
            }
            if (isAdding) {
                currentStep = 1;
                showStep(currentStep);
            }
        }

        function checkboxesFor(name) {
            return Array.from(document.querySelectorAll(`input[name="${name}"]`));
        }

        function labelTextFor(checkbox) {
            const label = document.querySelector(`label[for="${checkbox.id}"]`);
            return label ? label.textContent.trim() : checkbox.value;
        }

        function updateIndicator() {
            for (let i = 1; i <= TOTAL_STEPS; i++) {
                const circle = document.querySelector(`[data-circle="${i}"]`);
                const line = document.querySelector(`[data-line="${i}"]`);
                const isCompleted = i < currentStep;
                const isActive = i === currentStep;

                if (circle) {
                    circle.classList.toggle('completed', isCompleted);
                    circle.classList.toggle('active', isActive);
                    circle.textContent = isCompleted ? '✓' : i;
                }
                if (line) line.classList.toggle('completed', isCompleted);
            }
        }

        function updateReview() {
            if (currentStep !== TOTAL_STEPS) return;

            const grades = checkboxesFor('grades[]').filter(cb => cb.checked).map(labelTextFor);
            const classes = checkboxesFor('classes[]').filter(cb => cb.checked).map(labelTextFor);
            const subjects = checkboxesFor('subject_ids[]').filter(cb => cb.checked).map(labelTextFor);

            document.getElementById('reviewGrades').textContent = grades.length ? grades.join(', ') : 'None';
            document.getElementById('reviewClasses').textContent = classes.length ? classes.join(', ') : 'None';
            document.getElementById('reviewSubjects').textContent = subjects.length ? subjects.join(', ') : 'None';
        }

        function validateStep(step) {
            const rules = {
                1: ['grades[]', 'Select at least one grade level'],
                2: ['classes[]', 'Select at least one classroom'],
                3: ['subject_ids[]', 'Select at least one subject'],
            };
            if (!rules[step]) return true;

            const [name, message] = rules[step];
            const hasSelection = checkboxesFor(name).some(cb => cb.checked);
            if (!hasSelection) {
                Swal.fire({ icon: 'warning', title: message, confirmButtonColor: '#0ea5e9' });
                return false;
            }
            return true;
        }

        function showStep(step) {
            document.querySelectorAll('.wizard-step').forEach(el => {
                el.classList.toggle('hidden', parseInt(el.dataset.step, 10) !== step);
            });

            els.back.classList.toggle('hidden', step === 1);
            els.next.classList.toggle('hidden', step === TOTAL_STEPS);
            els.save.classList.toggle('hidden', step !== TOTAL_STEPS);

            updateIndicator();
            updateReview();
        }

        function nextStep() {
            if (!validateStep(currentStep)) return;
            if (currentStep < TOTAL_STEPS) {
                currentStep++;
                showStep(currentStep);
            }
        }

        function prevStep() {
            if (currentStep > 1) {
                currentStep--;
                showStep(currentStep);
            }
        }

        function confirmAssignmentDelete(id) {
            Swal.fire({
                title: 'Delete assignment?',
                text: 'The teacher will be unlinked from this record.',
                icon: 'warning',
                showCancelButton: true,
                confirmButtonColor: '#e11d48',
                confirmButtonText: 'Yes, Delete',
            }).then(result => {
                if (!result.isConfirmed) return;

                Swal.fire({
                    title: 'Also clear marks?',
                    text: 'Wipe entered scores associated with this record?',
                    icon: 'warning',
                    showCancelButton: true,
                    confirmButtonColor: '#e11d48',
                    cancelButtonColor: '#64748b',
                    confirmButtonText: 'Yes, Wipe Marks',
                    cancelButtonText: 'Keep Marks',
                }).then(markResult => {
                    let url = `?teacher_id=<?= $selected_teacher_id ?>&delete_id=${id}`;
                    if (markResult.isConfirmed) url += '&clear_marks=1';
                    window.location.href = url;
                });
            });
        }

        function confirmCancelSession() {
            Swal.fire({
                title: 'Reset session?',
                text: 'Discard current progress and switch teacher?',
                icon: 'question',
                showCancelButton: true,
                confirmButtonColor: '#0ea5e9',
                cancelButtonColor: '#64748b',
                confirmButtonText: 'Proceed',
            }).then(result => {
                if (result.isConfirmed) window.location.href = window.location.pathname;
            });
        }

        return {
            nextStep,
            prevStep,
            confirmAssignmentDelete,
            confirmCancelSession,
            toggleAddingMode
        };
    })();
</script>

</body>
</html>