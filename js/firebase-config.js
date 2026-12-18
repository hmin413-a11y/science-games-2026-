// ───────────────────────────────────────────────────────────────
// 선택 설정 파일 (처음에는 아무것도 바꾸지 않아도 돼요!)
//
// ▶ 기본 방식(P2P): CONFIG 를 비워 둔 채 GitHub 에만 올리면 돼요.
//   교사 브라우저가 서버 역할을 하고, 학생은 로그인 없이 방 코드와 모둠 이름으로 입장해요.
//
// ▶ Firebase 방식: README 의 "고급: Firebase" 를 따라 아래 CONFIG 를 채우면
//   구글 로그인 + 클라우드 저장 방식으로 바뀌어요. (교사 컴퓨터가 꺼져도 데이터가 남아요)
//   ※ 이 값은 비밀번호가 아니라서 공개되어도 괜찮아요.
// ───────────────────────────────────────────────────────────────
export const CONFIG = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: "",
};

// P2P 방식에서 PeerJS 연결 서버를 직접 지정하고 싶을 때만 채워요. (보통은 비워 두세요)
// 예: { host: "peer.mydomain.kr", port: 443, path: "/", secure: true }
export const PEER = {};

// 교사 암호 (P2P 방식, 선택). 비워 두면 주소 끝에 ?teacher 만 붙이면 교사 화면이 열려요.
// 교사 화면 안의 "교사 암호 만들기"에서 만든 값을 여기에 붙여 넣으면 암호가 필요해져요.
export const TEACHER_HASH = "";
