"use client";
export default function GlobalError({ reset }: { reset: () => void }) {
  return <html lang="ko"><body style={{ fontFamily: "Arial, sans-serif", textAlign: "center", padding: 40 }}><h1>페이지를 불러오지 못했습니다.</h1><p>잠시 후 다시 시도해 주세요.</p><button onClick={reset}>다시 시도</button></body></html>;
}
