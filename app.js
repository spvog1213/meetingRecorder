'use strict';

// ── Gemini API 설정 ───────────────────────────────────
const GEMINI_API_KEY_STORAGE_KEY = 'meetingRecorder.geminiApiKey';
const GEMINI_MODEL = 'gemini-2.5-flash-lite';

// ── 상태 ──────────────────────────────────────────────
let recognition = null;
let finalTranscript = '';
let interimTranscript = '';
let isRecording = false;
let timerInterval = null;
let seconds = 0;

// ── DOM 참조 ──────────────────────────────────────────
const el = {
  status:       () => document.getElementById('statusBadge'),
  timer:        () => document.getElementById('timer'),
  startBtn:     () => document.getElementById('startBtn'),
  stopBtn:      () => document.getElementById('stopBtn'),
  clearBtn:     () => document.getElementById('clearBtn'),
  summarizeBtn: () => document.getElementById('summarizeBtn'),
  copyBtn:      () => document.getElementById('copyBtn'),
  apiKeyBtn:    () => document.getElementById('apiKeyBtn'),
  apiKeyDialog: () => document.getElementById('apiKeyDialog'),
  apiKeyInput:  () => document.getElementById('apiKeyInput'),
  transcript:   () => document.getElementById('transcriptBox'),
  summary:      () => document.getElementById('summaryBox'),
  charCount:    () => document.getElementById('charCount'),
};

document.addEventListener('DOMContentLoaded', () => {
  renderApiKeyState();

  if (!getApiKey()) {
    openApiKeyDialog();
  }
});

// ── Speech Recognition ────────────────────────────────
function initRecognition() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    el.transcript().innerHTML =
      '<p style="color:var(--danger);font-size:14px;">⚠️ 이 브라우저는 Web Speech API를 지원하지 않습니다.<br>Chrome 또는 Edge를 사용해 주세요.</p>';
    el.startBtn().disabled = true;
    return null;
  }

  const r = new SR();
  r.lang = 'ko-KR';
  r.continuous = true;
  r.interimResults = true;
  r.maxAlternatives = 1;

  r.onresult = (e) => {
    interimTranscript = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) {
        finalTranscript += e.results[i][0].transcript + ' ';
      } else {
        interimTranscript += e.results[i][0].transcript;
      }
    }
    renderTranscript();
  };

  r.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    setStatus('오류: ' + e.error, 'error');
  };

  r.onend = () => {
    if (isRecording) r.start();
  };

  return r;
}

function renderTranscript() {
  const box = el.transcript();
  const text = finalTranscript + (interimTranscript
    ? `<span class="interim">${interimTranscript}</span>`
    : '');
  box.innerHTML = text || '<p class="placeholder">녹음 시작 버튼을 눌러 회의를 시작하세요</p>';
  box.scrollTop = box.scrollHeight;

  const count = finalTranscript.replace(/\s/g, '').length;
  el.charCount().textContent = count.toLocaleString() + '자';
  el.summarizeBtn().disabled = !finalTranscript.trim();
}

// ── 타이머 ─────────────────────────────────────────────
function startTimer() {
  seconds = 0;
  timerInterval = setInterval(() => {
    seconds++;
    const m = String(Math.floor(seconds / 60)).padStart(2, '0');
    const s = String(seconds % 60).padStart(2, '0');
    el.timer().textContent = m + ':' + s;
  }, 1000);
}

function stopTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
}

// ── 상태 표시 ──────────────────────────────────────────
function setStatus(label, type = '') {
  const badge = el.status();
  badge.textContent = label;
  badge.className = 'badge' + (type ? ' ' + type : '');
}

function getApiKey() {
  return localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY) || '';
}

function renderApiKeyState() {
  const btn = el.apiKeyBtn();
  if (!btn) return;

  const hasKey = Boolean(getApiKey());
  btn.classList.toggle('configured', hasKey);
  btn.title = hasKey ? 'API 키 변경' : 'API 키 설정';
  btn.setAttribute('aria-label', btn.title);
}

function openApiKeyDialog() {
  const dialog = el.apiKeyDialog();
  const input = el.apiKeyInput();

  input.value = getApiKey();
  dialog.classList.remove('hidden');
  setTimeout(() => input.focus(), 0);
}

function closeApiKeyDialog() {
  el.apiKeyDialog().classList.add('hidden');
}

function saveApiKey() {
  const key = el.apiKeyInput().value.trim();

  if (!key) {
    alert('Gemini API 키를 입력해 주세요.');
    return;
  }

  localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, key);
  renderApiKeyState();
  closeApiKeyDialog();
}

function clearApiKey() {
  localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
  el.apiKeyInput().value = '';
  renderApiKeyState();
}

function buildSummaryPrompt(transcript) {
  return `당신은 회의 내용을 깔끔하게 정리하는 전문가입니다.
주어진 회의 내용을 다음 형식으로 정리해주세요. 마크다운 없이 일반 텍스트로만 작성하세요:

📋 핵심 요약
(2-3문장으로 회의 전체 내용 요약)

✅ 주요 논의 사항
• 항목 1
• 항목 2

📌 결정된 사항
• 결정 1 (없으면 "특별한 결정 없음"으로 표기)

🗂 액션 아이템
• 담당자/항목 (없으면 "미정"으로 표기)

항목이 없는 섹션도 반드시 포함하고, 내용이 부족하면 "파악 불가"로 표기하세요.

다음 회의 내용을 정리해주세요:

${transcript}`;
}

async function requestGeminiSummary(transcript) {
  const apiKey = getApiKey();

  if (!apiKey) {
    openApiKeyDialog();
    throw new Error('Gemini API 키를 먼저 저장해 주세요.');
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: buildSummaryPrompt(transcript) }],
          },
        ],
        generationConfig: {
          maxOutputTokens: 1000,
          temperature: 0.3,
        },
      }),
    },
  );

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.error?.message || `Gemini API 오류 (${res.status})`);
  }

  const summary = data.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || '')
    .join('')
    .trim();

  if (!summary) {
    throw new Error('Gemini 응답에서 요약을 찾을 수 없습니다.');
  }

  return summary;
}

// ── 공개 함수 (onclick에서 호출) ───────────────────────
function startRecording() {
  if (!recognition) recognition = initRecognition();
  if (!recognition) return;

  isRecording = true;
  recognition.start();
  setStatus('녹음 중', 'recording');

  el.startBtn().disabled = true;
  el.stopBtn().disabled = false;
  startTimer();
}

function stopRecording() {
  isRecording = false;
  if (recognition) recognition.stop();

  setStatus('완료', 'done');
  el.startBtn().disabled = false;
  el.stopBtn().disabled = true;
  stopTimer();

  interimTranscript = '';
  renderTranscript();
}

function clearAll() {
  if (isRecording) stopRecording();

  finalTranscript = '';
  interimTranscript = '';
  seconds = 0;

  el.transcript().innerHTML = '<p class="placeholder">녹음 시작 버튼을 눌러 회의를 시작하세요</p>';
  el.summary().innerHTML = '<p class="placeholder">녹음 후 요약하기 버튼을 누르면 Gemini가 내용을 정리합니다</p>';
  el.charCount().textContent = '0자';
  el.timer().textContent = '00:00';
  el.summarizeBtn().disabled = true;
  el.copyBtn().disabled = true;
  setStatus('대기 중', '');
}

async function summarize() {
  const text = finalTranscript.trim();
  if (!text) return;

  if (!getApiKey()) {
    openApiKeyDialog();
    return;
  }

  const btn = el.summarizeBtn();
  btn.disabled = true;

  el.summary().innerHTML =
    '<div class="loading-wrap"><div class="dots"><span></span><span></span><span></span></div>Gemini가 분석 중...</div>';
  el.copyBtn().disabled = true;

  try {
    el.summary().textContent = await requestGeminiSummary(text);
    el.copyBtn().disabled = false;
  } catch (err) {
    console.error(err);
    el.summary().textContent = '오류: ' + err.message;
  } finally {
    btn.disabled = false;
  }
}

async function copySummary() {
  const text = el.summary().textContent;
  if (!text) return;

  try {
    await navigator.clipboard.writeText(text);
    const btn = el.copyBtn();
    const original = btn.innerHTML;
    btn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`;
    setTimeout(() => { btn.innerHTML = original; }, 1500);
  } catch {
    alert('클립보드 복사에 실패했습니다.');
  }
}
