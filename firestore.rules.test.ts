// Phase 0 Security TDD Specification for Markaz At-Ta'allum Firestore Rules
// Verifies all 12 "Dirty Dozen" adversarial payloads are rejected with PERMISSION_DENIED.

export const DIRTY_DOZEN_CASES = [
  {
    id: 1,
    name: 'Shadow field injection on quiz create',
    path: 'quizzes/quiz_shadow_1',
    op: 'create',
    auth: { uid: 'teacher_1', email: 't@example.com', email_verified: true },
    payload: {
      title: 'Kuis Nahwu',
      programName: 'Nahwu',
      subjectName: 'Nahwu Dasar',
      description: 'Latihan',
      teacherName: 'Ustadz A',
      authorUid: 'teacher_1',
      status: 'published',
      questionCount: 1,
      questions: [{ prompt: 'Apa itu fiil?', options: ['Kata kerja', 'Kata benda', 'Huruf', 'Isim'], correctIndex: 0, explanation: '' }],
      isAdmin: true
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 2,
    name: 'Identity spoofing on quiz authorUid',
    path: 'quizzes/quiz_spoof_1',
    op: 'create',
    auth: { uid: 'attacker_1', email: 'a@example.com', email_verified: true },
    payload: {
      title: 'Kuis Palsu',
      programName: 'Nahwu',
      subjectName: 'Nahwu',
      description: '',
      teacherName: 'Hacker',
      authorUid: 'teacher_1',
      status: 'published',
      questionCount: 1,
      questions: [{ prompt: 'P', options: ['A', 'B', 'C', 'D'], correctIndex: 0, explanation: '' }]
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 3,
    name: 'Unverified email write blocked',
    path: 'user_profiles/unverified_1',
    op: 'create',
    auth: { uid: 'unverified_1', email: 'lutpiisigmaa85@gmail.com', email_verified: false },
    payload: {
      uid: 'unverified_1',
      markazUserId: 'usr_1',
      displayName: 'Spoof Admin',
      photoDataUrl: ''
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 4,
    name: 'Client timestamp tampering rejected',
    path: 'quizzes/quiz_time_1',
    op: 'create',
    auth: { uid: 'teacher_1', email: 't@example.com', email_verified: true },
    payload: {
      title: 'Kuis Waktu',
      programName: 'Tajwid',
      subjectName: 'Tajwid',
      description: '',
      teacherName: 'Ustadz A',
      authorUid: 'teacher_1',
      status: 'draft',
      questionCount: 1,
      questions: [{ prompt: 'P', options: ['A', 'B', 'C', 'D'], correctIndex: 0, explanation: '' }],
      createdAt: '2020-01-01T00:00:00Z'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 5,
    name: 'Draft quiz read blocked for student',
    path: 'quizzes/draft_quiz_1',
    op: 'get',
    auth: { uid: 'student_1', email: 's@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 6,
    name: 'Oversized question array rejected',
    path: 'quizzes/quiz_big_1',
    op: 'create',
    auth: { uid: 'teacher_1', email: 't@example.com', email_verified: true },
    payload: {
      title: 'A'.repeat(250),
      programName: 'Nahwu',
      subjectName: 'Nahwu',
      description: '',
      teacherName: 'Ustadz',
      authorUid: 'teacher_1',
      status: 'published',
      questionCount: 30,
      questions: new Array(30).fill({ prompt: 'Q', options: ['A', 'B', 'C', 'D'], correctIndex: 0, explanation: '' })
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 7,
    name: 'Orphaned attempt for missing quiz rejected',
    path: 'quiz_attempts/att_orphan_1',
    op: 'create',
    auth: { uid: 'student_1', email: 's@example.com', email_verified: true },
    payload: {
      quizId: 'nonexistent_quiz_999',
      quizTitle: 'Fake',
      quizAuthorUid: 'teacher_1',
      studentUid: 'student_1',
      studentName: 'Murid',
      score: 100,
      correctCount: 5,
      totalQuestions: 5,
      status: 'completed'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 8,
    name: 'Attempt quizAuthorUid spoofing rejected',
    path: 'quiz_attempts/att_spoof_author',
    op: 'create',
    auth: { uid: 'student_1', email: 's@example.com', email_verified: true },
    payload: {
      quizId: 'real_quiz_1',
      quizTitle: 'Kuis Asli',
      quizAuthorUid: 'wrong_teacher_uid',
      studentUid: 'student_1',
      studentName: 'Murid',
      score: 100,
      correctCount: 1,
      totalQuestions: 1,
      status: 'completed'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 9,
    name: 'Score tampering on completed attempt blocked',
    path: 'quiz_attempts/att_done_1',
    op: 'update',
    auth: { uid: 'student_1', email: 's@example.com', email_verified: true },
    payload: { score: 100, correctCount: 10 },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 10,
    name: 'Cross-user profile read blocked',
    path: 'user_profiles/other_user_uid',
    op: 'get',
    auth: { uid: 'student_1', email: 's@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 11,
    name: 'Profile photo payload poisoning blocked',
    path: 'user_profiles/student_1',
    op: 'update',
    auth: { uid: 'student_1', email: 's@example.com', email_verified: true },
    payload: { photoDataUrl: 'javascript:alert(1)' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 12,
    name: 'Self-assignment into admins registry blocked',
    path: 'admins/attacker_1',
    op: 'create',
    auth: { uid: 'attacker_1', email: 'a@example.com', email_verified: true },
    payload: { uid: 'attacker_1' },
    expected: 'PERMISSION_DENIED'
  }
];
