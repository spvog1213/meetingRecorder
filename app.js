'use strict';

// ── Claude API 설정 ───────────────────────────────────
const CLAUDE_API_KEY_STORAGE_KEY = 'meetingRecorder.claudeApiKey';
const PARTICIPANTS_STORAGE_KEY = 'meetingRecorder.participants';
const CURRENT_SPEAKER_STORAGE_KEY = 'meetingRecorder.currentSpeaker';
const CLAUDE_MODEL = 'claude-opus-5-5';
const ANTHROPIC_SDK_URL = 'https://esm.sh/@anthropic-ai/sdk@1.25.0';
const DEFAULT_PARTICIPANTS = ['참석자 1', '참석자 2', '참석자 3'];

// ── 상태 ──────────────────────────────────────────────
let recognition = null;
let finalTranscript = '';
let interimTranscript = '';
let utteranceSpeakerNames = {}; // 음성 인식 결과 번호 → 그 발화가 시작될 때의 발화자 이름
let participants = [];
let currentSpeakerId = '';
let editingParticipantId = '';
let isRecording = false;
let timerInterval = null;
let seconds = 0;

// ── DOM 참조 ──────────────────────────────────────────
const el = {
  status:               () => document.getElementById('statusBadge'),
  timer:                () => document.getElementById('timer'),
  startBtn:             () => document.getElementById('startBtn'),
  stopBtn:              () => document.getElementById('stopBtn'),
  clearBtn:             () => document.getElementById('clearBtn'),
  summarizeBtn:         () => document.getElementById('summarizeBtn'),
  copyBtn:              () => document.getElementById('copyBtn'),
  apiKeyBtn:            () => document.getElementById('apiKeyBtn'),
  apiKeyDialog:         () => document.getElementById('apiKeyDialog'),
  apiKeyInput:          () => document.getElementById('apiKeyInput'),
  participantList:      () => document.getElementById('participantList'),
  addParticipantBtn:    () => document.getElementById('addParticipantBtn'),
  transcript:           () => document.getElementById('transcriptBox'),
  summary:              () => document.getElementById('summaryBox'),
  charCount:            () => document.getElementById('charCount'),
  closeApiKeyDialogBtn: () => document.getElementById('closeApiKeyDialogBtn'),
  clearApiKeyBtn:       () => document.getElementById('clearApiKeyBtn'),
  saveApiKeyBtn:        () => document.getElementById('saveApiKeyBtn'),
};

document.addEventListener('DOMContentLoaded', () => {
  loadParticipants();
  renderParticipants();
  renderApiKeyState();

  el.startBtn()?.addEventListener('click', startRecording);
  el.stopBtn()?.addEventListener('click', stopRecording);
  el.clearBtn()?.addEventListener('click', clearAll);
  el.summarizeBtn()?.addEventListener('click', summarize);
  el.copyBtn()?.addEventListener('click', copySummary);
  el.apiKeyBtn()?.addEventListener('click', openApiKeyDialog);
  el.addParticipantBtn()?.addEventListener('click', addParticipant);
  el.participantList()?.addEventListener('click', handleParticipantClick);
  el.participantList()?.addEventListener('keydown', handleParticipantKeydown);
  el.participantList()?.addEventListener('focusout', handleParticipantFocusout);
  el.closeApiKeyDialogBtn()?.addEventListener('click', closeApiKeyDialog);
  el.clearApiKeyBtn()?.addEventListener('click', clearApiKey);
  el.saveApiKeyBtn()?.addEventListener('click', saveApiKey);

  if (!getApiKey()) {
    openApiKeyDialog();
  }
});

// ── Speech Recognition ────────────────────────────────
function initRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    el.transcript().innerHTML =
      '<p style="color:var(--danger);font-size:14px;">⚠️ 이 브라우저는 Web Speech API를 지원하지 않습니다.<br>Chrome 또는 Edge를 사용해 주세요.</p>';
    el.startBtn().disabled = true;
    return null;
  }

  const speechRecognition = new SpeechRecognition();
  speechRecognition.lang = 'ko-KR';
  speechRecognition.continuous = true;
  speechRecognition.interimResults = true;
  speechRecognition.maxAlternatives = 1;

  speechRecognition.onstart = () => {
    utteranceSpeakerNames = {};
  };

  speechRecognition.onresult = (e) => {
    interimTranscript = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (!(i in utteranceSpeakerNames)) {
        utteranceSpeakerNames[i] = getCurrentSpeakerName();
      }

      const text = e.results[i][0].transcript.trim();
      if (!text) continue;

      const line = `[${utteranceSpeakerNames[i]}] ${text}\n`;
      if (e.results[i].isFinal) {
        finalTranscript += line;
      } else {
        interimTranscript += line;
      }
    }
    renderTranscript();
  };

  speechRecognition.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    setStatus('오류: ' + e.error, 'error');
  };

  speechRecognition.onend = () => {
    if (isRecording) speechRecognition.start();
  };

  return speechRecognition;
}

function renderTranscript() {
  const box = el.transcript();
  const interimText = interimTranscript.trim();
  const text = escapeHtml(finalTranscript) + (interimText
    ? `<span class="interim">${escapeHtml(interimText)}</span>`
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

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function loadParticipants() {
  try {
    const saved = JSON.parse(localStorage.getItem(PARTICIPANTS_STORAGE_KEY) || '[]');
    participants = Array.isArray(saved)
      ? saved.map(normalizeParticipant).filter(Boolean)
      : [];
  } catch {
    participants = [];
  }

  if (participants.length === 0) {
    participants = DEFAULT_PARTICIPANTS.map((name) => createParticipant(name));
  }

  const savedSpeaker = localStorage.getItem(CURRENT_SPEAKER_STORAGE_KEY);
  currentSpeakerId = participants.some((participant) => participant.id === savedSpeaker)
    ? savedSpeaker
    : participants.find((participant) => participant.name === savedSpeaker)?.id || participants[0].id;
}

function saveParticipants() {
  localStorage.setItem(PARTICIPANTS_STORAGE_KEY, JSON.stringify(participants));
  localStorage.setItem(CURRENT_SPEAKER_STORAGE_KEY, currentSpeakerId);
}

function createParticipant(name) {
  return {
    id: `participant-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
  };
}

function normalizeParticipant(value) {
  if (typeof value === 'string') {
    const name = value.trim();
    return name ? createParticipant(name) : null;
  }

  if (value && typeof value === 'object') {
    const name = String(value.name || '').trim();
    const id = String(value.id || '').trim();
    return name ? { id: id || createParticipant(name).id, name } : null;
  }

  return null;
}

function getCurrentSpeaker() {
  return participants.find((participant) => participant.id === currentSpeakerId) || participants[0];
}

function getCurrentSpeakerName() {
  return getCurrentSpeaker()?.name || '참석자';
}

function renderParticipants() {
  const list = el.participantList();
  if (!list) return;

  list.innerHTML = participants
    .map((participant) => renderParticipantChip(participant))
    .join('');

  if (editingParticipantId) {
    const input = Array.from(list.querySelectorAll('.participant-edit-input'))
      .find((item) => item.dataset.editId === editingParticipantId);
    input?.focus();
    input?.select();
  }
}

function renderParticipantChip(participant) {
  const isActive = participant.id === currentSpeakerId;
  const isEditing = participant.id === editingParticipantId;
  const activeClass = isActive ? ' active' : '';

  if (isEditing) {
    return `<div class="participant-chip${activeClass}" role="listitem" data-participant-id="${escapeHtml(participant.id)}">
      <input class="participant-edit-input" data-edit-id="${escapeHtml(participant.id)}" value="${escapeHtml(participant.name)}" aria-label="참석자 이름 수정" />
    </div>`;
  }

  return `<div class="participant-chip${activeClass}" role="listitem" data-participant-id="${escapeHtml(participant.id)}">
    <button class="participant-name" type="button" data-action="select" title="${escapeHtml(participant.name)}">${escapeHtml(participant.name)}</button>
    <button class="participant-action" type="button" data-action="edit" aria-label="${escapeHtml(participant.name)} 이름 수정" title="이름 수정">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
    </button>
    <button class="participant-action" type="button" data-action="delete" aria-label="${escapeHtml(participant.name)} 삭제" title="삭제">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
    </button>
  </div>`;
}

function setCurrentSpeaker(id) {
  if (!participants.some((participant) => participant.id === id)) return;

  currentSpeakerId = id;
  saveParticipants();
  renderTranscript();
  renderParticipants();
}

function addParticipant() {
  const name = getNextParticipantName();
  const participant = createParticipant(name);

  participants.push(participant);
  currentSpeakerId = participant.id;
  editingParticipantId = participant.id;
  saveParticipants();
  renderParticipants();
  renderTranscript();
}

function getNextParticipantName() {
  let number = participants.length + 1;
  let name = `참석자 ${number}`;

  while (participants.some((participant) => participant.name === name)) {
    number++;
    name = `참석자 ${number}`;
  }

  return name;
}

function handleParticipantClick(event) {
  const chip = event.target.closest('[data-participant-id]');
  if (!chip) return;

  const action = event.target.closest('[data-action]')?.dataset.action || 'select';
  const id = chip.dataset.participantId;

  if (action === 'edit') {
    editingParticipantId = id;
    renderParticipants();
    return;
  }

  if (action === 'delete') {
    removeParticipant(id);
    return;
  }

  setCurrentSpeaker(id);
}

function handleParticipantKeydown(event) {
  if (!event.target.matches('.participant-edit-input')) return;

  if (event.key === 'Enter') {
    saveParticipantName(event.target.dataset.editId, event.target.value);
  }

  if (event.key === 'Escape') {
    editingParticipantId = '';
    renderParticipants();
  }
}

function handleParticipantFocusout(event) {
  if (!event.target.matches('.participant-edit-input')) return;

  saveParticipantName(event.target.dataset.editId, event.target.value);
}

function saveParticipantName(id, value) {
  const participant = participants.find((item) => item.id === id);
  if (!participant) return;

  const name = value.trim();
  if (!name) {
    editingParticipantId = '';
    renderParticipants();
    return;
  }

  participant.name = name;
  editingParticipantId = '';
  saveParticipants();
  renderParticipants();
  renderTranscript();
}

function removeParticipant(id) {
  if (participants.length <= 1) {
    alert('참석자는 최소 1명이 필요합니다.');
    return;
  }

  participants = participants.filter((participant) => participant.id !== id);

  if (currentSpeakerId === id) {
    currentSpeakerId = participants[0].id;
  }

  if (editingParticipantId === id) {
    editingParticipantId = '';
  }

  saveParticipants();
  renderParticipants();
  renderTranscript();
}

function getApiKey() {
  return localStorage.getItem(CLAUDE_API_KEY_STORAGE_KEY) || '';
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
    alert('Claude API 키를 입력해 주세요.');
    return;
  }

  localStorage.setItem(CLAUDE_API_KEY_STORAGE_KEY, key);
  renderApiKeyState();
  closeApiKeyDialog();
}

function clearApiKey() {
  localStorage.removeItem(CLAUDE_API_KEY_STORAGE_KEY);
  el.apiKeyInput().value = '';
  renderApiKeyState();
}

function buildSummaryPrompt(transcript) {
  return `당신은 회의 내용을 깔끔하게 정리하는 전문가입니다.
주어진 회의 내용을 다음 형식으로 정리해주세요. 마크다운 없이 일반 텍스트로만 작성하세요:
회의 내용에는 [참석자 이름] 형식의 발화자 라벨이 포함되어 있습니다. 참석자별 발언과 담당자를 반영해서 정리하세요.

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

async function requestClaudeSummary(transcript) {
  const apiKey = getApiKey();

  if (!apiKey) {
    openApiKeyDialog();
    throw new Error('Claude API 키를 먼저 저장해 주세요.');
  }

  const { default: Anthropic } = await import(ANTHROPIC_SDK_URL);
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });

  let message;
  try {
    message = await client.beta.messages
      .stream({
        model: CLAUDE_MODEL,
        max_tokens: 64000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        messages: [{ role: 'user', content: buildSummaryPrompt(transcript) }],
      })
      .finalMessage();
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      throw new Error('Claude API 키가 올바르지 않습니다.');
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new Error('요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
    }
    if (err instanceof Anthropic.APIError) {
      throw new Error(`Claude API 오류 (${err.status ?? '연결 실패'}): ${err.message}`);
    }
    throw err;
  }

  if (message.stop_reason === 'refusal') {
    throw new Error('Claude가 이 내용의 요약을 거절했습니다.');
  }

  const summary = message.content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('')
    .trim();

  if (!summary) {
    throw new Error('Claude 응답에서 요약을 찾을 수 없습니다.');
  }

  return summary;
}

// ── 녹음/요약 동작 ────────────────────────────────────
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
  el.summary().innerHTML = '<p class="placeholder">녹음 후 요약하기 버튼을 누르면 Claude가 내용을 정리합니다</p>';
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
    '<div class="loading-wrap"><div class="dots"><span></span><span></span><span></span></div>Claude가 분석 중...</div>';
  el.copyBtn().disabled = true;

  try {
    el.summary().textContent = await requestClaudeSummary(text);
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
