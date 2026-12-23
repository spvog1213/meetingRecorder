# 회의 기록기

Web Speech API로 음성을 텍스트로 변환하고, 사용자가 입력한 Claude API 키로 회의 내용을 요약합니다.
API 키는 사용자의 브라우저 localStorage에 저장되며, 서버나 소스코드에는 저장되지 않습니다.

## 구조

```
meeting-recorder/
├── index.html
├── style.css
└── app.js           ← Claude API 직접 호출
└── README.md
```

## 배포 방법

### 프론트엔드 배포

```
https://github.com/spvog1213/meetingRecorder.git
```

## 사용 방법

1. 페이지에 처음 접속하면 Claude API 키 입력창이 열립니다.
2. Claude Console(https://platform.claude.com)에서 발급받은 키를 입력하고 저장합니다. Claude API는 유료라서 크레딧 충전이 필요합니다.
3. 참석자 버튼에서 현재 발화자를 선택합니다.
4. 참석자 추가 버튼으로 새 참석자를 만들고, 참석자 버튼 안의 수정/삭제 아이콘으로 이름을 관리합니다.
5. 녹음 중 확정된 발화는 `[참석자] 내용` 형식으로 기록됩니다.
6. 녹음 후 요약하기 버튼을 누르면 브라우저에서 Claude API를 직접 호출합니다.
7. 헤더의 키 버튼으로 API 키를 변경하거나 삭제할 수 있습니다.

## 로컬 개발

`index.html`을 브라우저에서 실행하면 됩니다.

## 보안

- API 키는 브라우저 localStorage에 저장됩니다.
- 이 방식은 개인용 또는 사용자가 자신의 키를 입력하는 BYOK 방식에 적합합니다.
- 공용 서비스에서 운영자 API 키를 브라우저에 넣으면 안 됩니다.
- 키가 노출되었다고 생각되면 Claude Console에서 키를 삭제하거나 재발급하세요.
