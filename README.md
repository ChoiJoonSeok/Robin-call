# 로빈과 통화
브라우저에서 바로 도는 영어, 일본어 말하기 연습 앱. 서버가 없고, 쓰는 사람마다 자기 Gemini 무료 API 키를 자기 폰에 넣는다. 이 저장소와 주소에는 키가 들어 있지 않다. 만 18세 이상만 사용.

- `engine.js` 실시간 음성 연결, `face.js` 입 모양과 표정, `prompts.js` 튜터 지시문, `scenarios.js` 상황 20개, `app.js` 화면
- HTTPS 주소에 이 폴더를 그대로 올리면 된다. 빌드 없음.
- `scenarios-ja.js` 일본어 첫마디와 표현, `yomi.js` 일본어 읽기(한글 발음, 히라가나).
- `practice.js` 통화 전 연습, `drills.js` 연습 문장.
- `lib/`는 kuromoji.js 0.1.2(Apache 2.0)와 IPADIC 사전. 사용 조건은 `lib/NOTICE.md`.
- 파일을 고치면 `index.html`, `app.js`, `prompts.js`의 `?v=` 숫자를 올려야 폰이 새 파일을 함께 받는다.
- `kids/`는 글을 못 읽는 아이를 위한 따로 된 페이지. AI, API 키, 받아쓰기, 녹음, 통신을 쓰지 않는다. Gemini API 약관이 만 18세 미만 대상 앱을 금지하므로 여기에 Gemini를 붙이지 않는다.
