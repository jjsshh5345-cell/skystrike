/* ═══════════════════════════════════════════════════════════════
   firebase-config.js — 글로벌 리더보드 연동 모듈
   ───────────────────────────────────────────────────────────────
   [설정 방법]
   1. https://console.firebase.google.com 에서 프로젝트 생성 (무료 Spark 플랜)
   2. 프로젝트 설정 > 일반 > "웹 앱 추가" → 발급된 firebaseConfig 를
      아래 FIREBASE_CONFIG 에 그대로 붙여넣기
   3. 빌드 > Firestore Database > "데이터베이스 만들기" (프로덕션 모드)
   4. Firestore "규칙" 탭에 아래 보안 규칙 적용:

      rules_version = '2';
      service cloud.firestore {
        match /databases/{database}/documents {
          match /scores/{doc} {
            allow read: if true;
            allow create: if
              request.resource.data.keys().hasOnly(['name','score','ts']) &&
              request.resource.data.name is string &&
              request.resource.data.name.size() >= 1 &&
              request.resource.data.name.size() <= 12 &&
              request.resource.data.score is int &&
              request.resource.data.score >= 0 &&
              request.resource.data.score <= 9999999;
            allow update, delete: if false;   // 조작 방지: 수정/삭제 금지
          }
        }
      }

   ※ 설정을 비워두면 자동으로 localStorage(내 기기 기록)로 동작합니다.
      Firebase 없이도 게임 테스트가 가능합니다.
   ═══════════════════════════════════════════════════════════════ */

const FIREBASE_CONFIG = {
  // 여기에 Firebase 콘솔에서 복사한 설정을 붙여넣으세요:
  // apiKey: "AIza...",
  // authDomain: "your-app.firebaseapp.com",
  // projectId: "your-app",
  // storageBucket: "your-app.appspot.com",
  // messagingSenderId: "...",
  // appId: "..."
};

const Leaderboard = (() => {
  const LOCAL_KEY = "skystrike_scores";
  let db = null;

  // Firebase 설정이 채워져 있으면 초기화
  if (FIREBASE_CONFIG.apiKey && typeof firebase !== "undefined") {
    try {
      firebase.initializeApp(FIREBASE_CONFIG);
      db = firebase.firestore();
      console.log("[Leaderboard] Firestore 연결됨");
    } catch (e) {
      console.warn("[Leaderboard] Firebase 초기화 실패, 로컬 모드로 전환:", e);
    }
  } else {
    console.log("[Leaderboard] Firebase 미설정 → localStorage 모드");
  }

  /** 점수 저장. 성공 시 true 반환 */
  async function submit(name, score) {
    name = String(name).trim().slice(0, 12);
    score = Math.max(0, Math.floor(Number(score) || 0));
    if (!name) return false;

    if (db) {
      await db.collection("scores").add({
        name,
        score,
        ts: firebase.firestore.FieldValue.serverTimestamp(),
      });
      return true;
    }
    // ── 로컬 폴백 ──
    const list = JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]");
    list.push({ name, score, ts: Date.now() });
    list.sort((a, b) => b.score - a.score);
    localStorage.setItem(LOCAL_KEY, JSON.stringify(list.slice(0, 50)));
    return true;
  }

  /** 상위 N개 조회. [{name, score}] 반환 */
  async function top(n = 10) {
    if (db) {
      const snap = await db
        .collection("scores")
        .orderBy("score", "desc")
        .limit(n)
        .get();
      return snap.docs.map((d) => d.data());
    }
    const list = JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]");
    return list.slice(0, n);
  }

  return { submit, top, isOnline: () => !!db };
})();
