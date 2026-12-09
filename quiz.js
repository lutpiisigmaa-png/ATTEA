// MARKAZ AT-TA'ALLUM — Interactive Quiz Module (Supabase + Auto-Program Sync + 3D Taalo Supervisor)
// - Auto-reads Programs (markaz_program) & Subjects (markaz_mata_pelajaran) directly from Supabase
// - Teachers / Admin / Executive create, edit, publish & delete multiple-choice quizzes in markaz_kuis
// - Live Realtime sync pushes published quizzes straight to Student Dashboards
// - Students play an Interactive Quiz Arena supervised by the detailed 3D Taalo with sound & confetti!

import { createId, escapeHtml, getActiveEnrollments, icon } from './config.js';
import { supabase } from './supabase-client.js';
import { mountTaalo3D, taaloAudio, taaloAvatarSvg } from './taalo.js';

const e = escapeHtml;

const CHEER_LINES = [
  'MasyaAllah! Jawabanmu tepat sekali! Hebat!',
  'Mumtaz! Otakmu encer banget, lanjut terus!',
  'Benar! Aku ikut senang melihat semangat belajarmu!',
  'Keren banget! Sedikit lagi menuju nilai sempurna!',
  'Tepat sasaran! Ilmu yang berkah insyaAllah!'
];

const ENCOURAGE_LINES = [
  'Belum tepat, tidak apa-apa! Lihat pembahasan singkatnya ya.',
  'Hampir benar! Tetap semangat, kesalahan adalah bagian dari belajar.',
  'Santai saja, yuk pahami jawaban yang benar supaya makin ingat!'
];

const SAMPLE_QUIZ_TEMPLATE = {
  id: 'sample-nahwu-preview',
  title: 'Kuis Pemula: Dasar Nahwu & Bahasa Arab',
  programId: '',
  programName: 'Bahasa Arab',
  subjectId: '',
  subjectName: 'Nahwu Dasar',
  description: 'Latihan singkat 3 soal untuk menguji pemahaman pembagian kata (Isim, Fi’il, Harf).',
  status: 'published',
  questions: [
    {
      prompt: 'Dalam ilmu Nahwu, kata (الكلمة) terbagi menjadi berapa jenis utama?',
      options: ['2 jenis (Isim dan Fi’il)', '3 jenis (Isim, Fi’il, dan Harf)', '4 jenis', '5 jenis'],
      correctIndex: 1,
      explanation: 'Al-Kalimah terbagi menjadi 3: Isim (kata benda), Fi’il (kata kerja), dan Harf (kata sambung/partikel).'
    },
    {
      prompt: 'Manakah di bawah ini yang termasuk contoh Fi’il Madhi (kata kerja lampau)?',
      options: ['كِتَابٌ (Kitabun)', 'فِي (Fi)', 'كَتَبَ (Kataba)', 'يَكْتُبُ (Yaktubu)'],
      correctIndex: 2,
      explanation: 'كَتَبَ (Kataba) artinya "telah menulis", merupakan Fi’il Madhi.'
    },
    {
      prompt: 'Tanda dasar i’rab Rafa’ (الرفع) pada isim mufrad adalah harakat…',
      options: ['Dhammah (ـُ)', 'Fathah (ـَ)', 'Kasrah (ـِ)', 'Sukun (ـْ)'],
      correctIndex: 0,
      explanation: 'Tanda asli Rafa’ pada isim mufrad adalah Dhammah, seperti مُحَمَّدٌ.'
    }
  ]
};

let realtimeChannel = null;
let moduleState = {
  role: 'student',
  user: null,
  db: null,
  quizzes: [],
  attempts: [],
  loading: true,
  schemaMissing: false,
  studentFilter: 'mine', // 'mine' | 'all'
  error: ''
};
let helpers = { showToast: () => {}, openDialog: null, ask: null };

function canManageQuizzes(role) {
  return ['teacher', 'admin', 'executive'].includes(role);
}

function isMissingTableError(err) {
  const msg = String(err?.message || err?.details || err?.code || '');
  return /42P01|PGRST205|does not exist|Could not find the table|relation .*markaz_kuis/i.test(msg);
}

function formatTs(ts) {
  try {
    const d = ts ? new Date(ts) : null;
    if (!d || Number.isNaN(d.getTime())) return 'Baru saja';
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return 'Baru saja';
  }
}

function scoreTone(score) {
  if (score >= 85) return { label: 'Mumtaz', cls: 'active' };
  if (score >= 70) return { label: 'Jayyid', cls: 'blue' };
  if (score >= 55) return { label: 'Maqbul', cls: 'pending' };
  return { label: 'Ayo Ulangi', cls: 'suspended' };
}

function resolveProgramName(programId, fallbackName, db) {
  if (programId && db?.tables?.programs) {
    const found = db.tables.programs.find(p => p.id === programId);
    if (found?.name) return found.name;
  }
  return fallbackName || 'Umum (Semua Program)';
}

function resolveSubjectName(subjectId, fallbackName, db) {
  if (subjectId && db?.tables?.subjects) {
    const found = db.tables.subjects.find(s => s.id === subjectId);
    if (found?.name) return found.name;
  }
  return fallbackName || '';
}

function fromQuizRow(row) {
  const questions = Array.isArray(row.daftar_soal) ? row.daftar_soal : [];
  return {
    id: row.id,
    title: row.judul || '',
    programId: row.id_program || '',
    programName: row.nama_program || '',
    subjectId: row.id_mata_pelajaran || '',
    subjectName: row.nama_mata_pelajaran || '',
    description: row.deskripsi || '',
    teacherId: row.id_pengajar || '',
    teacherName: row.nama_pengajar || '',
    status: row.status === 'draft' ? 'draft' : 'published',
    questions,
    questionCount: Number(row.jumlah_soal || questions.length || 0),
    createdAt: row.dibuat_pada || '',
    updatedAt: row.diperbarui_pada || ''
  };
}

function fromAttemptRow(row) {
  return {
    id: row.id,
    quizId: row.id_kuis,
    quizTitle: row.judul_kuis || 'Kuis',
    programId: row.id_program || '',
    studentId: row.id_santri,
    studentName: row.nama_santri || 'Murid',
    score: Number(row.skor || 0),
    correctCount: Number(row.jumlah_benar || 0),
    totalQuestions: Number(row.total_soal || 0),
    completedAt: row.selesai_pada || ''
  };
}

function sanitizeQuestions(rawQuestions) {
  const list = Array.isArray(rawQuestions) ? rawQuestions : [];
  const cleaned = list
    .map(q => ({
      prompt: String(q?.prompt || '').trim().slice(0, 400),
      options: (Array.isArray(q?.options) ? q.options : []).slice(0, 4).map(o => String(o || '').trim().slice(0, 200)),
      correctIndex: Math.min(3, Math.max(0, Number.parseInt(q?.correctIndex, 10) || 0)),
      explanation: String(q?.explanation || '').trim().slice(0, 400)
    }))
    .filter(q => q.prompt && q.options.length === 4 && q.options.every(Boolean));
  if (!cleaned.length) throw new Error('Tambahkan minimal 1 soal lengkap dengan 4 pilihan jawaban.');
  if (cleaned.length > 25) throw new Error('Maksimal 25 soal per kuis.');
  return cleaned;
}

// ============================================================================
// SUPABASE QUIZ DATA LAYER
// ============================================================================
async function loadQuizData() {
  const isManager = canManageQuizzes(moduleState.role);
  const userId = moduleState.user?.id || '';

  let quizQuery = supabase
    .from('markaz_kuis')
    .select('*')
    .order('diperbarui_pada', { ascending: false })
    .limit(120);

  if (!isManager) {
    quizQuery = quizQuery.eq('status', 'published');
  }

  const { data: quizRows, error: quizErr } = await quizQuery;
  if (quizErr) {
    if (isMissingTableError(quizErr)) {
      moduleState.schemaMissing = true;
      moduleState.quizzes = [];
      moduleState.attempts = [];
      moduleState.loading = false;
      moduleState.error = '';
      renderQuizSection();
      return;
    }
    throw quizErr;
  }

  moduleState.schemaMissing = false;
  moduleState.quizzes = (quizRows || []).map(fromQuizRow);

  let attQuery = supabase
    .from('markaz_hasil_kuis')
    .select('*')
    .order('selesai_pada', { ascending: false })
    .limit(isManager ? 100 : 40);

  if (!isManager && userId) {
    attQuery = attQuery.eq('id_santri', userId);
  }

  const { data: attRows, error: attErr } = await attQuery;
  if (!attErr) {
    moduleState.attempts = (attRows || []).map(fromAttemptRow);
  }

  moduleState.loading = false;
  moduleState.error = '';
  renderQuizSection();
}

async function saveQuizToSupabase(quizInput, existingQuiz = null) {
  const questions = sanitizeQuestions(quizInput.questions);
  const title = String(quizInput.title || '').trim().slice(0, 120);
  if (!title) throw new Error('Judul kuis wajib diisi.');

  const db = moduleState.db;
  const programId = String(quizInput.programId || '').trim() || null;
  const subjectId = String(quizInput.subjectId || '').trim() || null;
  const programName = programId
    ? resolveProgramName(programId, quizInput.programName, db)
    : String(quizInput.programName || 'Umum (Semua Program)').trim().slice(0, 80);
  const subjectName = subjectId
    ? resolveSubjectName(subjectId, quizInput.subjectName, db)
    : String(quizInput.subjectName || '').trim().slice(0, 80);

  const payload = {
    judul: title,
    id_program: programId,
    nama_program: programName,
    id_mata_pelajaran: subjectId,
    nama_mata_pelajaran: subjectName,
    deskripsi: String(quizInput.description || '').trim().slice(0, 500),
    id_pengajar: existingQuiz?.teacherId || moduleState.user?.id || null,
    nama_pengajar: String(quizInput.teacherName || moduleState.user?.name || 'Pengajar Markaz').trim().slice(0, 80),
    status: quizInput.status === 'draft' ? 'draft' : 'published',
    daftar_soal: questions,
    jumlah_soal: questions.length
  };

  if (existingQuiz?.id) {
    const { error } = await supabase
      .from('markaz_kuis')
      .update(payload)
      .eq('id', existingQuiz.id);
    if (error) throw new Error(`Gagal memperbarui kuis: ${error.message}`);
  } else {
    const { error } = await supabase
      .from('markaz_kuis')
      .insert({ id: createId('kuis'), ...payload });
    if (error) throw new Error(`Gagal menyimpan kuis: ${error.message}`);
  }
  await loadQuizData();
}

async function deleteQuizFromSupabase(quizId) {
  const { error } = await supabase.from('markaz_kuis').delete().eq('id', quizId);
  if (error) throw new Error(`Gagal menghapus kuis: ${error.message}`);
  await loadQuizData();
}

async function saveAttemptToSupabase({ quiz, correctCount, totalQuestions }) {
  const user = moduleState.user;
  if (!user?.id) throw new Error('Profil murid tidak ditemukan.');
  const total = Math.max(1, Number(totalQuestions || 1));
  const correct = Math.min(total, Math.max(0, Number(correctCount || 0)));
  const score = Math.round((correct / total) * 100);

  const { error } = await supabase.from('markaz_hasil_kuis').insert({
    id: createId('hasil-kuis'),
    id_kuis: quiz.id,
    judul_kuis: String(quiz.title || 'Kuis Markaz').slice(0, 120),
    id_program: quiz.programId || null,
    id_santri: user.id,
    nama_santri: String(user.name || 'Murid Markaz').slice(0, 80),
    skor: score,
    jumlah_benar: correct,
    total_soal: total
  });
  if (error) throw new Error(error.message);
  await loadQuizData();
  return score;
}

export function quizSectionShell(role) {
  const isManager = canManageQuizzes(role);
  return `<section id="kuis" class="panel panel-accent-orange quiz-section">
    <div class="panel-head">
      <div>
        <h2>${isManager ? 'Kuis Interaktif (Terhubung Program Supabase)' : 'Kuis Interaktif'}</h2>
        <p>${isManager
          ? 'Buat atau perbarui kuis pilihan ganda dengan Program & Madah otomatis dari Supabase. Kuis yang diterbitkan langsung masuk ke dashboard murid!'
          : 'Latihan soal seru ditemani Taalo 3D.'}</p>
      </div>
      <div class="quiz-head-actions" data-quiz-head-actions></div>
    </div>
    <div id="kuis-mount" class="quiz-mount">
      <div class="quiz-loading">${isManager ? 'Memuat data kuis dari Supabase…' : 'Memuat daftar kuis…'}</div>
    </div>
  </section>`;
}

function spawnBurstConfetti(container) {
  if (!container) return;
  const colors = ['#f59e0b', '#1677c8', '#38bdf8', '#22c55e', '#fbbf24', '#ffffff'];
  for (let i = 0; i < 20; i++) {
    const piece = document.createElement('span');
    piece.className = 'quiz-confetti-dot';
    piece.style.background = colors[i % colors.length];
    piece.style.left = `${45 + (Math.random() - 0.5) * 34}%`;
    piece.style.top = `${42 + (Math.random() - 0.5) * 20}%`;
    const tx = (Math.random() - 0.5) * 220;
    const ty = -40 - Math.random() * 120;
    const rot = (Math.random() - 0.5) * 420;
    piece.style.setProperty('--tx', `${tx.toFixed(1)}px`);
    piece.style.setProperty('--ty', `${ty.toFixed(1)}px`);
    piece.style.setProperty('--rot', `${rot.toFixed(1)}deg`);
    container.appendChild(piece);
    setTimeout(() => piece.remove(), 950);
  }
}

// ============================================================================
// INTERACTIVE QUIZ ARENA MODAL (With Detailed 3D Taalo Supervisor + Sound!)
// ============================================================================
function openQuizArena(quiz, { previewOnly = false } = {}) {
  const questions = Array.isArray(quiz?.questions) ? quiz.questions : [];
  if (!questions.length) {
    helpers.showToast('Kuis ini belum memiliki soal.', 'error');
    return;
  }

  window.dispatchEvent(new CustomEvent('markaz:quiz-stage-toggle', { detail: { active: true } }));

  const progLabel = resolveProgramName(quiz.programId, quiz.programName, moduleState.db);
  const subjLabel = resolveSubjectName(quiz.subjectId, quiz.subjectName, moduleState.db);

  const backdrop = document.createElement('div');
  backdrop.className = 'quiz-arena-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', `Kuis ${quiz.title}`);
  backdrop.innerHTML = `
    <div class="quiz-arena-modal">
      <header class="quiz-arena-top">
        <div class="quiz-arena-meta">
          <span class="quiz-arena-pill">${e(subjLabel ? `${progLabel} · ${subjLabel}` : progLabel)}</span>
          ${previewOnly ? '<span class="quiz-arena-pill orange">Mode Pratinjau</span>' : ''}
          <span class="quiz-streak-pill" data-quiz-streak hidden>Combo x0</span>
        </div>
        <div class="quiz-arena-controls">
          <button type="button" class="quiz-arena-icon-btn" data-arena-sound aria-label="Atur suara kuis"></button>
          <button type="button" class="quiz-arena-icon-btn" data-arena-close aria-label="Tutup kuis">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 6L6 18"/><path d="M6 6l12 12"/></svg>
          </button>
        </div>
      </header>

      <div class="quiz-taalo-stage" data-quiz-taalo-stage>
        <div class="quiz-taalo-3d-host" data-quiz-taalo-3d>${taaloAvatarSvg('curious')}</div>
        <div class="quiz-taalo-speech" data-quiz-taalo-speech>
          <strong>Taalo 3D Mengawasi:</strong>
          <span data-quiz-speech-text>Bismillah! Baca soalnya baik-baik ya, aku siap menyemangatimu!</span>
        </div>
      </div>

      <div class="quiz-progress-wrap">
        <div class="quiz-progress-info">
          <strong data-quiz-title>${e(quiz.title)}</strong>
          <span data-quiz-counter>Soal 1 / ${questions.length}</span>
        </div>
        <div class="quiz-progress-bar"><div class="quiz-progress-fill" data-quiz-progress-fill style="width:0%"></div></div>
      </div>

      <div class="quiz-arena-body" data-quiz-body></div>
    </div>
  `;
  document.body.appendChild(backdrop);
  document.body.style.overflow = 'hidden';

  const stageEl = backdrop.querySelector('[data-quiz-taalo-stage]');
  const taaloHost = backdrop.querySelector('[data-quiz-taalo-3d]');
  const speechTextEl = backdrop.querySelector('[data-quiz-speech-text]');
  const speechBox = backdrop.querySelector('[data-quiz-taalo-speech]');
  const counterEl = backdrop.querySelector('[data-quiz-counter]');
  const progressFill = backdrop.querySelector('[data-quiz-progress-fill]');
  const streakEl = backdrop.querySelector('[data-quiz-streak]');
  const bodyEl = backdrop.querySelector('[data-quiz-body]');
  const soundBtn = backdrop.querySelector('[data-arena-sound]');
  const closeBtn = backdrop.querySelector('[data-arena-close]');

  let quiz3d = null;
  let closed = false;
  let idx = 0;
  let correctCount = 0;
  let streak = 0;
  let answered = false;

  function renderSoundBtn() {
    const muted = taaloAudio.isMuted();
    soundBtn.innerHTML = muted
      ? '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>'
      : '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
    soundBtn.title = muted ? 'Nyalakan suara' : 'Matikan suara';
  }
  renderSoundBtn();
  const unsubSound = taaloAudio.onChange(renderSoundBtn);
  soundBtn.addEventListener('click', () => taaloAudio.toggleMute());

  mountTaalo3D(taaloHost, { mode: 'supervisor', mood: 'curious' }).then(ctrl => {
    if (closed) {
      ctrl?.dispose();
      return;
    }
    quiz3d = ctrl;
  });

  function setTaaloSpeech(msg, tone = 'neutral') {
    speechTextEl.textContent = msg;
    speechBox.classList.remove('is-correct', 'is-wrong');
    if (tone === 'correct') speechBox.classList.add('is-correct');
    if (tone === 'wrong') speechBox.classList.add('is-wrong');
  }

  function closeArena() {
    if (closed) return;
    closed = true;
    unsubSound();
    quiz3d?.dispose();
    backdrop.remove();
    document.body.style.overflow = '';
    window.removeEventListener('keydown', onEsc);
    window.dispatchEvent(new CustomEvent('markaz:quiz-stage-toggle', { detail: { active: false } }));
  }

  const onEsc = ev => { if (ev.key === 'Escape') closeArena(); };
  window.addEventListener('keydown', onEsc);
  closeBtn.addEventListener('click', closeArena);
  backdrop.addEventListener('click', ev => { if (ev.target === backdrop) closeArena(); });

  function renderQuestion() {
    answered = false;
    const q = questions[idx];
    counterEl.textContent = `Soal ${idx + 1} / ${questions.length}`;
    progressFill.style.width = `${Math.round((idx / questions.length) * 100)}%`;
    quiz3d?.setMood('curious');
    setTaaloSpeech(
      idx === 0
        ? 'Bismillah! Baca soalnya baik-baik ya, aku mengawasi dan mendukungmu!'
        : `Lanjut ke soal nomor ${idx + 1}! Fokus dan pilih jawaban paling tepat ya.`,
      'neutral'
    );

    const letters = ['A', 'B', 'C', 'D'];
    bodyEl.innerHTML = `
      <div class="quiz-question-card">
        <h3>${e(q.prompt)}</h3>
        <div class="quiz-options-grid">
          ${q.options.map((opt, optIdx) => `
            <button type="button" class="quiz-option-btn" data-opt-idx="${optIdx}">
              <span class="quiz-opt-letter">${letters[optIdx]}</span>
              <span class="quiz-opt-text">${e(opt)}</span>
            </button>
          `).join('')}
        </div>
        <div class="quiz-feedback-box" data-quiz-feedback hidden></div>
        <div class="quiz-arena-footer" data-quiz-next-wrap hidden>
          <button type="button" class="btn btn-orange" data-quiz-next>
            ${idx + 1 < questions.length ? 'Soal Berikutnya →' : 'Lihat Hasil Akhir →'}
          </button>
        </div>
      </div>
    `;

    bodyEl.querySelectorAll('[data-opt-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (answered) return;
        answered = true;
        const chosen = Number(btn.dataset.optIdx);
        const isCorrect = chosen === q.correctIndex;

        bodyEl.querySelectorAll('[data-opt-idx]').forEach(other => {
          const oi = Number(other.dataset.optIdx);
          other.disabled = true;
          if (oi === q.correctIndex) other.classList.add('is-correct');
          else if (oi === chosen && !isCorrect) other.classList.add('is-wrong');
        });

        const feedbackBox = bodyEl.querySelector('[data-quiz-feedback]');
        const nextWrap = bodyEl.querySelector('[data-quiz-next-wrap]');
        feedbackBox.hidden = false;
        nextWrap.hidden = false;

        if (isCorrect) {
          correctCount += 1;
          streak += 1;
          streakEl.hidden = false;
          streakEl.textContent = `Combo x${streak}`;
          taaloAudio.correct();
          quiz3d?.setMood('celebrate', { jump: true, spin: true, wave: true });
          spawnBurstConfetti(stageEl);
          const line = streak >= 3
            ? `MasyaAllah! Combo x${streak} berturut-turut! Kamu luar biasa!`
            : CHEER_LINES[idx % CHEER_LINES.length];
          setTaaloSpeech(line, 'correct');
          feedbackBox.className = 'quiz-feedback-box is-correct';
          feedbackBox.innerHTML = `<strong>Jawaban Benar!</strong>${q.explanation ? `<p>${e(q.explanation)}</p>` : ''}`;
        } else {
          streak = 0;
          streakEl.hidden = true;
          taaloAudio.wrong();
          quiz3d?.setMood('encourage', { jump: false });
          setTaaloSpeech(ENCOURAGE_LINES[idx % ENCOURAGE_LINES.length], 'wrong');
          feedbackBox.className = 'quiz-feedback-box is-wrong';
          feedbackBox.innerHTML = `<strong>Jawaban yang benar: ${letters[q.correctIndex]}. ${e(q.options[q.correctIndex])}</strong>${q.explanation ? `<p>${e(q.explanation)}</p>` : ''}`;
        }

        bodyEl.querySelector('[data-quiz-next]')?.addEventListener('click', () => {
          taaloAudio.pop();
          idx += 1;
          if (idx < questions.length) renderQuestion();
          else renderResult();
        });
      });
    });
  }

  async function renderResult() {
    progressFill.style.width = '100%';
    counterEl.textContent = `Selesai · ${questions.length}/${questions.length}`;
    const score = Math.round((correctCount / questions.length) * 100);
    const meta = scoreTone(score);

    if (score >= 60) {
      taaloAudio.fanfare();
      quiz3d?.setMood('celebrate', { jump: true, spin: true, wave: true });
      spawnBurstConfetti(stageEl);
      setTaaloSpeech(
        score === 100
          ? 'Allahu Akbar! Skor 100 sempurna! Taalo sangat bangga padamu!'
          : `MasyaAllah! Kamu meraih skor ${score} (${meta.label})! Pertahankan ya!`,
        'correct'
      );
    } else {
      taaloAudio.chirp();
      quiz3d?.setMood('happy', { jump: true, wave: true });
      setTaaloSpeech(`Bagus sudah mencoba! Skor ${score}. Yuk murajaah sebentar lalu coba lagi!`, 'neutral');
    }

    bodyEl.innerHTML = `
      <div class="quiz-result-card">
        <div class="quiz-score-ring ${score >= 70 ? 'is-high' : 'is-mid'}">
          <strong>${score}</strong>
          <span>${e(meta.label)}</span>
        </div>
        <h3>${score >= 85 ? 'Luar Biasa, Barakallahu Fiik!' : score >= 60 ? 'Capaian Bagus!' : 'Terus Semangat Belajar!'}</h3>
        <p class="muted">Kamu menjawab benar <strong>${correctCount}</strong> dari <strong>${questions.length}</strong> soal pada kuis <strong>${e(quiz.title)}</strong>.</p>
        <p class="quiz-save-status" data-quiz-save-status>${previewOnly ? 'Mode pratinjau — skor tidak disimpan sebagai nilai murid.' : 'Menyimpan skor kuismu…'}</p>
        <div class="quiz-result-actions">
          <button type="button" class="btn btn-secondary" data-quiz-retry>Ulangi Kuis</button>
          <button type="button" class="btn btn-orange" data-quiz-done>Selesai</button>
        </div>
      </div>
    `;

    bodyEl.querySelector('[data-quiz-retry]')?.addEventListener('click', () => {
      taaloAudio.pop();
      idx = 0;
      correctCount = 0;
      streak = 0;
      streakEl.hidden = true;
      renderQuestion();
    });
    bodyEl.querySelector('[data-quiz-done]')?.addEventListener('click', closeArena);

    if (!previewOnly && !moduleState.schemaMissing) {
      const statusEl = bodyEl.querySelector('[data-quiz-save-status]');
      try {
        await saveAttemptToSupabase({
          quiz,
          correctCount,
          totalQuestions: questions.length
        });
        if (statusEl) statusEl.textContent = 'Skor berhasil disimpan!';
        window.dispatchEvent(new CustomEvent('markaz:taalo-react', {
          detail: { text: `MasyaAllah! Kuis "${quiz.title}" selesai dengan skor ${score}!` }
        }));
      } catch (err) {
        if (statusEl) statusEl.textContent = 'Skor tampil di layar; belum berhasil disimpan saat ini.';
        console.error(err);
      }
    }
  }

  renderQuestion();
}

// ============================================================================
// TEACHER / STAFF QUIZ BUILDER DIALOG (AUTO-READS SUPABASE PROGRAMS & SUBJECTS)
// ============================================================================
function openQuizEditor(existingQuiz = null) {
  if (!helpers.openDialog) return;
  const db = moduleState.db;
  const user = moduleState.user;
  const allPrograms = db?.tables?.programs || [];
  const allSubjects = db?.tables?.subjects || [];
  const programSubjects = db?.tables?.programSubjects || [];

  // If teacher has specific assignments, highlight their assigned programs first while still allowing all
  const teacherAssigns = user?.role === 'teacher'
    ? (db?.tables?.assignments || []).filter(a => a.teacherId === user.id && a.active)
    : [];
  const defaultProgramId = existingQuiz?.programId || teacherAssigns[0]?.programId || allPrograms[0]?.id || '';
  const defaultSubjectId = existingQuiz?.subjectId || teacherAssigns[0]?.subjectId || '';

  let draftQuestions = existingQuiz?.questions?.length
    ? existingQuiz.questions.map(q => ({
        prompt: q.prompt || '',
        options: [q.options?.[0] || '', q.options?.[1] || '', q.options?.[2] || '', q.options?.[3] || ''],
        correctIndex: Number.isInteger(q.correctIndex) ? q.correctIndex : 0,
        explanation: q.explanation || ''
      }))
    : [{ prompt: '', options: ['', '', '', ''], correctIndex: 0, explanation: '' }];

  const view = helpers.openDialog(existingQuiz ? 'Edit Kuis Interaktif (Supabase)' : 'Buat Kuis Baru (Supabase)', `
    <form class="quiz-editor-form" data-quiz-editor-form>
      <div class="quiz-editor-grid">
        <label>Judul Kuis
          <input name="title" required maxlength="120" value="${e(existingQuiz?.title || '')}" placeholder="Contoh: Kuis Nahwu Bab Isim & Fi'il">
        </label>
        <label>Status Publikasi
          <select name="status">
            <option value="published" ${existingQuiz?.status !== 'draft' ? 'selected' : ''}>Terbitkan langsung ke Murid</option>
            <option value="draft" ${existingQuiz?.status === 'draft' ? 'selected' : ''}>Simpan sebagai Draf</option>
          </select>
        </label>
      </div>
      <div class="quiz-editor-grid">
        <label>Program (Otomatis dari Supabase)
          <select name="programId" data-quiz-program-select>
            <option value="">Umum (Semua Program)</option>
            ${allPrograms.map(p => `<option value="${e(p.id)}" ${defaultProgramId === p.id ? 'selected' : ''}>${e(p.name)}</option>`).join('')}
          </select>
        </label>
        <label>Madah / Mata Pelajaran (Otomatis)
          <select name="subjectId" data-quiz-subject-select></select>
        </label>
      </div>
      <label>Deskripsi Singkat (Opsional)
        <textarea name="description" rows="2" maxlength="500" placeholder="Instruksi singkat untuk murid sebelum memulai kuis...">${e(existingQuiz?.description || '')}</textarea>
      </label>

      <div class="quiz-q-header">
        <strong>Daftar Soal (<span data-q-count>${draftQuestions.length}</span>/25)</strong>
        <button type="button" class="btn btn-secondary btn-sm" data-add-question>+ Tambah Soal</button>
      </div>
      <div class="quiz-q-list" data-q-list></div>

      <div class="dialog-actions">
        <button type="button" class="btn btn-secondary" data-close>Batal</button>
        <button type="submit" class="btn btn-orange" data-save-quiz-btn>${existingQuiz ? 'Simpan Perubahan' : 'Terbitkan Kuis'}</button>
      </div>
    </form>
  `);

  const form = view.dialog.querySelector('[data-quiz-editor-form]');
  const progSelect = view.dialog.querySelector('[data-quiz-program-select]');
  const subjSelect = view.dialog.querySelector('[data-quiz-subject-select]');
  const qListEl = view.dialog.querySelector('[data-q-list]');
  const qCountEl = view.dialog.querySelector('[data-q-count]');
  const addQBtn = view.dialog.querySelector('[data-add-question]');

  function refreshSubjectsForProgram(selectedSubjId = '') {
    const pid = progSelect.value;
    let filtered = allSubjects;
    if (pid) {
      const linkedIds = new Set(
        programSubjects.filter(ps => ps.programId === pid && ps.active !== false).map(ps => ps.subjectId)
      );
      if (linkedIds.size > 0) {
        filtered = allSubjects.filter(s => linkedIds.has(s.id));
      }
    }
    subjSelect.innerHTML = `<option value="">Umum / Semua Madah</option>${filtered.map(s =>
      `<option value="${e(s.id)}" ${selectedSubjId === s.id ? 'selected' : ''}>${e(s.name)}</option>`
    ).join('')}`;
  }
  refreshSubjectsForProgram(defaultSubjectId);
  progSelect.addEventListener('change', () => refreshSubjectsForProgram(''));

  function syncDraftFromDom() {
    const cards = [...qListEl.querySelectorAll('[data-q-card]')];
    if (!cards.length) return;
    draftQuestions = cards.map(card => ({
      prompt: card.querySelector('[data-q-prompt]')?.value || '',
      options: [0, 1, 2, 3].map(i => card.querySelector(`[data-q-opt="${i}"]`)?.value || ''),
      correctIndex: Number.parseInt(card.querySelector('[data-q-correct]')?.value || '0', 10) || 0,
      explanation: card.querySelector('[data-q-exp]')?.value || ''
    }));
  }

  function renderQuestionCards() {
    qCountEl.textContent = String(draftQuestions.length);
    addQBtn.disabled = draftQuestions.length >= 25;
    const letters = ['A', 'B', 'C', 'D'];
    qListEl.innerHTML = draftQuestions.map((q, i) => `
      <div class="quiz-q-card" data-q-card="${i}">
        <div class="quiz-q-card-top">
          <strong>Soal #${i + 1}</strong>
          ${draftQuestions.length > 1 ? `<button type="button" class="btn btn-danger btn-sm" data-del-q="${i}">Hapus</button>` : ''}
        </div>
        <label>Pertanyaan
          <input data-q-prompt required maxlength="400" value="${e(q.prompt)}" placeholder="Tulis pertanyaan soal nomor ${i + 1}...">
        </label>
        <div class="quiz-opt-editor-grid">
          ${letters.map((L, oi) => `
            <label>Pilihan ${L}
              <input data-q-opt="${oi}" required maxlength="200" value="${e(q.options[oi] || '')}" placeholder="Jawaban ${L}">
            </label>
          `).join('')}
        </div>
        <div class="quiz-editor-grid">
          <label>Kunci Jawaban Benar
            <select data-q-correct>
              ${letters.map((L, oi) => `<option value="${oi}" ${q.correctIndex === oi ? 'selected' : ''}>Pilihan ${L}</option>`).join('')}
            </select>
          </label>
          <label>Pembahasan Singkat (Opsional)
            <input data-q-exp maxlength="400" value="${e(q.explanation)}" placeholder="Ditampilkan Taalo 3D setelah murid menjawab">
          </label>
        </div>
      </div>
    `).join('');

    qListEl.querySelectorAll('[data-del-q]').forEach(btn => {
      btn.addEventListener('click', () => {
        syncDraftFromDom();
        const delIdx = Number(btn.dataset.delQ);
        if (draftQuestions.length > 1) {
          draftQuestions.splice(delIdx, 1);
          renderQuestionCards();
        }
      });
    });
  }

  renderQuestionCards();

  addQBtn.addEventListener('click', () => {
    syncDraftFromDom();
    if (draftQuestions.length >= 25) return;
    draftQuestions.push({ prompt: '', options: ['', '', '', ''], correctIndex: 0, explanation: '' });
    renderQuestionCards();
    qListEl.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    syncDraftFromDom();
    const saveBtn = form.querySelector('[data-save-quiz-btn]');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Menyimpan…';
    try {
      const fd = new FormData(form);
      const programId = String(fd.get('programId') || '');
      const subjectId = String(fd.get('subjectId') || '');
      await saveQuizToSupabase({
        title: fd.get('title'),
        programId,
        programName: resolveProgramName(programId, 'Umum (Semua Program)', db),
        subjectId,
        subjectName: resolveSubjectName(subjectId, '', db),
        description: fd.get('description'),
        status: fd.get('status'),
        teacherName: user?.name || 'Pengajar Markaz',
        questions: draftQuestions
      }, existingQuiz);
      view.close();
      taaloAudio.correct();
      helpers.showToast(
        fd.get('status') === 'published'
          ? 'Kuis berhasil diterbitkan ke Supabase dan langsung masuk ke dashboard murid!'
          : 'Kuis tersimpan sebagai draf di Supabase.',
        'success'
      );
    } catch (err) {
      helpers.showToast(err?.message || 'Gagal menyimpan kuis ke Supabase.', 'error');
      saveBtn.disabled = false;
      saveBtn.textContent = existingQuiz ? 'Simpan Perubahan' : 'Terbitkan Kuis';
    }
  });
}

// ============================================================================
// RENDER QUIZ SECTION INSIDE #kuis-mount
// ============================================================================
function renderQuizSection() {
  const mount = document.getElementById('kuis-mount');
  const headActions = document.querySelector('[data-quiz-head-actions]');
  if (!mount) return;

  const isManager = canManageQuizzes(moduleState.role);
  const { quizzes, attempts, loading, schemaMissing, error } = moduleState;

  if (headActions) {
    if (!schemaMissing && isManager) {
      headActions.innerHTML = `<button type="button" class="btn btn-orange btn-sm" data-quiz-create>${icon('plus')}<span>Buat Kuis Baru</span></button>`;
      headActions.querySelector('[data-quiz-create]')?.addEventListener('click', () => openQuizEditor(null));
    } else {
      headActions.innerHTML = '';
    }
  }

  if (loading && !quizzes.length && !schemaMissing && !error) {
    mount.innerHTML = `<div class="quiz-loading">${isManager ? 'Memuat data kuis dari Supabase…' : 'Memuat daftar kuis…'}</div>`;
    return;
  }

  if (schemaMissing) {
    if (!isManager) {
      mount.innerHTML = `
        <div class="quiz-empty-box">
          <h3>Belum ada kuis aktif saat ini</h3>
          <p>Kuis terbaru dari ustadz atau ustadzah akan langsung tampil di sini.</p>
          <div class="quiz-connect-actions">
            <button type="button" class="btn btn-orange btn-sm" data-preview-sample-quiz>Coba Latihan Bersama Taalo 3D</button>
          </div>
        </div>
      `;
      mount.querySelector('[data-preview-sample-quiz]')?.addEventListener('click', () => {
        taaloAudio.swoop();
        openQuizArena(SAMPLE_QUIZ_TEMPLATE, { previewOnly: true });
      });
      return;
    }

    mount.innerHTML = `
      <div class="quiz-connect-card">
        <div class="quiz-connect-icon">${taaloAvatarSvg('happy')}</div>
        <div class="quiz-connect-copy">
          <h3>Tabel Kuis Supabase Siap Dipasang</h3>
          <p>Modul kuis sudah terhubung ke <strong>Program &amp; Madah Supabase</strong>. Jalankan file <code>sql/13_modul_kuis_interaktif.sql</code> sekali di <strong>Supabase SQL Editor</strong> agar kuis guru langsung sinkron ke dashboard murid.</p>
          <div class="quiz-connect-actions">
            <button type="button" class="btn btn-orange" data-copy-quiz-sql>Salin SQL Supabase</button>
            <button type="button" class="btn btn-secondary" data-preview-sample-quiz>Coba Arena Taalo 3D</button>
            <button type="button" class="btn btn-secondary" data-retry-quiz-load>Muat Ulang</button>
          </div>
        </div>
      </div>
    `;
    mount.querySelector('[data-copy-quiz-sql]')?.addEventListener('click', async () => {
      try {
        const res = await fetch('./sql/13_modul_kuis_interaktif.sql');
        const sql = await res.text();
        await navigator.clipboard.writeText(sql);
        taaloAudio.chirp();
        helpers.showToast('Kode SQL Supabase disalin! Tempel lalu klik Run di Supabase SQL Editor.', 'success');
      } catch {
        helpers.showToast('Buka file sql/13_modul_kuis_interaktif.sql untuk menyalin SQL.', 'info');
      }
    });
    mount.querySelector('[data-preview-sample-quiz]')?.addEventListener('click', () => {
      taaloAudio.swoop();
      openQuizArena(SAMPLE_QUIZ_TEMPLATE, { previewOnly: true });
    });
    mount.querySelector('[data-retry-quiz-load]')?.addEventListener('click', () => {
      moduleState.loading = true;
      renderQuizSection();
      loadQuizData().catch(err => {
        moduleState.loading = false;
        moduleState.error = err?.message || 'Gagal memuat ulang kuis.';
        renderQuizSection();
      });
    });
    return;
  }

  if (error) {
    mount.innerHTML = `<div class="notice-banner orange"><p>${e(error)}</p></div>`;
    return;
  }

  const db = moduleState.db;

  // TEACHER / ADMIN / EXECUTIVE VIEW
  if (isManager) {
    const publishedCount = quizzes.filter(q => q.status === 'published').length;
    const avgScore = attempts.length
      ? Math.round(attempts.reduce((s, a) => s + Number(a.score || 0), 0) / attempts.length)
      : null;

    mount.innerHTML = `
      <div class="stats-grid quiz-stats-row">
        <article class="stat-card stat-blue"><span class="stat-label">Total Kuis</span><strong>${quizzes.length}</strong><small>${publishedCount} aktif di murid</small></article>
        <article class="stat-card stat-orange"><span class="stat-label">Pengerjaan Murid</span><strong>${attempts.length}</strong><small>Tersimpan di Supabase</small></article>
        <article class="stat-card stat-blue"><span class="stat-label">Rata-Rata Skor</span><strong>${avgScore !== null ? `${avgScore}%` : '—'}</strong><small>Capaian kuis murid</small></article>
      </div>
      ${quizzes.length ? `
        <div class="quiz-cards-grid">
          ${quizzes.map(q => {
            const pName = resolveProgramName(q.programId, q.programName, db);
            const sName = resolveSubjectName(q.subjectId, q.subjectName, db);
            return `
              <article class="quiz-card ${q.status === 'published' ? 'is-live' : 'is-draft'}">
                <div class="quiz-card-top">
                  <span class="badge ${q.status === 'published' ? 'active' : 'pending'}">${q.status === 'published' ? 'Aktif di Murid' : 'Draf'}</span>
                  <span class="quiz-q-pill">${q.questionCount || q.questions?.length || 0} Soal</span>
                </div>
                <h3>${e(q.title)}</h3>
                <p class="quiz-card-meta">${e(pName)}${sName ? ` · ${e(sName)}` : ''} · ${e(q.teacherName || 'Pengajar')}</p>
                ${q.description ? `<p class="quiz-card-desc">${e(q.description)}</p>` : ''}
                <div class="quiz-card-actions">
                  <button type="button" class="btn btn-sm" data-quiz-preview="${e(q.id)}">Uji Coba</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-quiz-edit="${e(q.id)}">Edit</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-quiz-toggle="${e(q.id)}">${q.status === 'published' ? 'Jadikan Draf' : 'Terbitkan'}</button>
                  <button type="button" class="btn btn-danger btn-sm" data-quiz-delete="${e(q.id)}">Hapus</button>
                </div>
              </article>
            `;
          }).join('')}
        </div>
      ` : `
        <div class="quiz-empty-box">
          <h3>Belum ada kuis di Supabase</h3>
          <p>Buat kuis pertama Anda dengan memilih Program &amp; Madah dari Supabase, atau mulai cepat dari contoh kuis Bahasa Arab.</p>
          <div class="quiz-connect-actions">
            <button type="button" class="btn btn-orange" data-quiz-create-inline>+ Buat Kuis Baru</button>
            <button type="button" class="btn btn-secondary" data-quiz-seed-sample>Buat Contoh Kuis Nahwu</button>
          </div>
        </div>
      `}
      ${attempts.length ? `
        <div class="quiz-results-panel">
          <h3>Hasil Pengerjaan Murid Terbaru</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Murid</th><th>Kuis</th><th>Benar</th><th>Skor</th><th>Tanggal</th></tr></thead>
              <tbody>
                ${attempts.slice(0, 30).map(att => {
                  const tone = scoreTone(Number(att.score || 0));
                  return `<tr>
                    <td><strong>${e(att.studentName || 'Murid')}</strong></td>
                    <td>${e(att.quizTitle || 'Kuis')}</td>
                    <td>${e(String(att.correctCount ?? 0))}/${e(String(att.totalQuestions ?? 0))}</td>
                    <td><span class="badge ${tone.cls}">${e(String(att.score ?? 0))}% · ${e(tone.label)}</span></td>
                    <td>${e(formatTs(att.completedAt))}</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}
    `;

    mount.querySelector('[data-quiz-create-inline]')?.addEventListener('click', () => openQuizEditor(null));
    mount.querySelector('[data-quiz-seed-sample]')?.addEventListener('click', async ev => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Membuat…';
      try {
        const firstProg = db?.tables?.programs?.[0];
        const firstSubj = db?.tables?.subjects?.[0];
        await saveQuizToSupabase({
          ...SAMPLE_QUIZ_TEMPLATE,
          programId: firstProg?.id || '',
          programName: firstProg?.name || SAMPLE_QUIZ_TEMPLATE.programName,
          subjectId: firstSubj?.id || '',
          subjectName: firstSubj?.name || SAMPLE_QUIZ_TEMPLATE.subjectName,
          teacherName: moduleState.user?.name || 'Pengajar Markaz'
        });
        taaloAudio.correct();
        helpers.showToast('Contoh Kuis Nahwu berhasil diterbitkan ke murid!', 'success');
      } catch (err) {
        btn.disabled = false;
        btn.textContent = 'Buat Contoh Kuis Nahwu';
        helpers.showToast(err?.message || 'Gagal membuat contoh kuis.', 'error');
      }
    });
    mount.querySelectorAll('[data-quiz-preview]').forEach(btn => {
      btn.addEventListener('click', () => {
        const q = quizzes.find(item => item.id === btn.dataset.quizPreview);
        if (q) openQuizArena(q, { previewOnly: true });
      });
    });
    mount.querySelectorAll('[data-quiz-edit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const q = quizzes.find(item => item.id === btn.dataset.quizEdit);
        if (q) openQuizEditor(q);
      });
    });
    mount.querySelectorAll('[data-quiz-toggle]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const q = quizzes.find(item => item.id === btn.dataset.quizToggle);
        if (!q) return;
        const nextStatus = q.status === 'published' ? 'draft' : 'published';
        try {
          await saveQuizToSupabase({ ...q, status: nextStatus }, q);
          taaloAudio.pop();
          helpers.showToast(nextStatus === 'published' ? 'Kuis diterbitkan ke murid!' : 'Kuis dipindahkan ke draf.', 'success');
        } catch (err) {
          helpers.showToast(err?.message || 'Gagal mengubah status kuis.', 'error');
        }
      });
    });
    mount.querySelectorAll('[data-quiz-delete]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const q = quizzes.find(item => item.id === btn.dataset.quizDelete);
        if (!q) return;
        const ok = helpers.ask
          ? await helpers.ask('Hapus kuis ini?', `Kuis "${q.title}" akan dihapus dari Supabase.`, 'Hapus Kuis')
          : true;
        if (!ok) return;
        try {
          await deleteQuizFromSupabase(q.id);
          helpers.showToast('Kuis berhasil dihapus.');
        } catch (err) {
          helpers.showToast(err?.message || 'Gagal menghapus kuis.', 'error');
        }
      });
    });
    return;
  }

  // STUDENT INTERACTIVE VIEW (Auto-Filtered by Enrolled Supabase Programs!)
  const enrolledProgramIds = new Set(
    getActiveEnrollments(moduleState.user?.id || '', db).map(enr => enr.programId).filter(Boolean)
  );
  const myQuizzes = enrolledProgramIds.size
    ? quizzes.filter(q => !q.programId || enrolledProgramIds.has(q.programId))
    : quizzes;
  const visibleQuizzes = moduleState.studentFilter === 'all' ? quizzes : myQuizzes;

  const bestByQuiz = new Map();
  attempts.forEach(att => {
    const prev = bestByQuiz.get(att.quizId);
    if (!prev || Number(att.score || 0) > Number(prev.score || 0)) bestByQuiz.set(att.quizId, att);
  });

  mount.innerHTML = `
    ${enrolledProgramIds.size && quizzes.length > myQuizzes.length ? `
      <div class="quiz-connect-actions" style="margin-bottom:14px">
        <button type="button" class="btn btn-sm ${moduleState.studentFilter === 'mine' ? 'btn-orange' : 'btn-secondary'}" data-quiz-filter="mine">Programku (${myQuizzes.length})</button>
        <button type="button" class="btn btn-sm ${moduleState.studentFilter === 'all' ? 'btn-orange' : 'btn-secondary'}" data-quiz-filter="all">Semua Kuis (${quizzes.length})</button>
      </div>
    ` : ''}
    ${visibleQuizzes.length ? `
      <div class="quiz-cards-grid">
        ${visibleQuizzes.map(q => {
          const best = bestByQuiz.get(q.id);
          const tone = best ? scoreTone(Number(best.score || 0)) : null;
          const pName = resolveProgramName(q.programId, q.programName, db);
          const sName = resolveSubjectName(q.subjectId, q.subjectName, db);
          return `
            <article class="quiz-card is-student-card">
              <div class="quiz-card-top">
                <span class="badge blue">${e(sName ? `${pName} · ${sName}` : pName)}</span>
                <span class="quiz-q-pill">${q.questionCount || q.questions?.length || 0} Soal</span>
              </div>
              <h3>${e(q.title)}</h3>
              <p class="quiz-card-meta">Pengajar: ${e(q.teacherName || 'Asatidzah Markaz')}</p>
              ${q.description ? `<p class="quiz-card-desc">${e(q.description)}</p>` : ''}
              <div class="quiz-card-foot">
                ${best ? `<span class="badge ${tone.cls}">Skor Terbaik: ${e(String(best.score))}%</span>` : '<span class="quiz-new-tag">Baru!</span>'}
                <button type="button" class="btn btn-orange btn-sm" data-quiz-play="${e(q.id)}">${best ? 'Kerjakan Lagi →' : 'Mulai Kuis →'}</button>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    ` : `
      <div class="quiz-empty-box">
        <h3>Belum ada kuis aktif saat ini</h3>
        <p>Kuis terbaru dari ustadz atau ustadzah akan langsung tampil di sini.</p>
      </div>
    `}
    ${attempts.length ? `
      <div class="quiz-results-panel">
        <h3>Riwayat Skor Kuismu</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Kuis</th><th>Benar</th><th>Skor</th><th>Tanggal</th></tr></thead>
            <tbody>
              ${attempts.slice(0, 15).map(att => {
                const tone = scoreTone(Number(att.score || 0));
                return `<tr>
                  <td><strong>${e(att.quizTitle || 'Kuis')}</strong></td>
                  <td>${e(String(att.correctCount ?? 0))}/${e(String(att.totalQuestions ?? 0))}</td>
                  <td><span class="badge ${tone.cls}">${e(String(att.score ?? 0))}% · ${e(tone.label)}</span></td>
                  <td>${e(formatTs(att.completedAt))}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    ` : ''}
  `;

  mount.querySelectorAll('[data-quiz-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      moduleState.studentFilter = btn.dataset.quizFilter;
      renderQuizSection();
    });
  });

  mount.querySelectorAll('[data-quiz-play]').forEach(btn => {
    btn.addEventListener('click', () => {
      const q = quizzes.find(item => item.id === btn.dataset.quizPlay);
      if (q) {
        taaloAudio.swoop();
        openQuizArena(q, { previewOnly: false });
      }
    });
  });
}

// ============================================================================
// MODULE LIFECYCLE INITIALIZER (Supabase + Realtime Auto-Sync)
// ============================================================================
export function mountQuizSection({ user, db, showToast, openDialog, ask }) {
  helpers = { showToast, openDialog, ask };
  moduleState.role = user?.role || 'student';
  moduleState.user = user;
  moduleState.db = db;
  moduleState.loading = true;
  moduleState.error = '';

  if (realtimeChannel) {
    supabase.removeChannel(realtimeChannel).catch(() => {});
    realtimeChannel = null;
  }

  renderQuizSection();

  loadQuizData().then(() => {
    if (moduleState.schemaMissing) return;
    realtimeChannel = supabase
      .channel('markaz-kuis-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'markaz_kuis' }, () => {
        loadQuizData().catch(() => {});
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'markaz_hasil_kuis' }, () => {
        loadQuizData().catch(() => {});
      })
      .subscribe();
  }).catch(err => {
    moduleState.loading = false;
    moduleState.error = canManageQuizzes(moduleState.role)
      ? `Belum dapat memuat kuis dari Supabase: ${err?.message || 'periksa koneksi.'}`
      : 'Belum dapat memuat daftar kuis. Coba muat ulang sebentar lagi.';
    console.error(err);
    renderQuizSection();
  });
}
