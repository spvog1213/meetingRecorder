# 회의 기록기

Web Speech API로 음성을 텍스트로 변환하고, 사용자가 입력한 Gemini API 키로 회의 내용을 요약합니다.
API 키는 사용자의 브라우저 localStorage에 저장되며, 서버나 소스코드에는 저장되지 않습니다.

## 구조

```
meeting-recorder/
├── public/
│   ├── index.html
│   ├── style.css
│   └── app.js           ← Gemini API 직접 호출
├── worker/              ← 이전 Worker 프록시 코드
└── README.md
```

## 배포 방법

### 프론트엔드 배포

`public/` 폴더를 원하는 곳에 배포하세요.

**Cloudflare Pages로 한 번에 배포하기 (권장):**
```bash
npx wrangler pages deploy public --project-name meeting-recorder-front
```

또는 Nginx, Apache, GitHub Pages, Vercel 등 정적 파일 호스팅 어디서든 가능합니다.

## 사용 방법

1. 페이지에 처음 접속하면 Gemini API 키 입력창이 열립니다.
2. Google AI Studio에서 발급받은 키를 입력하고 저장합니다.
3. 녹음 후 요약하기 버튼을 누르면 브라우저에서 Gemini API를 직접 호출합니다.
4. 헤더의 키 버튼으로 API 키를 변경하거나 삭제할 수 있습니다.

## 로컬 개발

`public/index.html`을 브라우저에서 열거나, 정적 파일 서버로 `public/` 폴더를 실행하면 됩니다.

## 보안

- API 키는 브라우저 localStorage에 저장됩니다.
- 이 방식은 개인용 또는 사용자가 자신의 키를 입력하는 BYOK 방식에 적합합니다.
- 공용 서비스에서 운영자 API 키를 브라우저에 넣으면 안 됩니다.
- 키가 노출되었다고 생각되면 Google AI Studio에서 키를 삭제하거나 재발급하세요.
