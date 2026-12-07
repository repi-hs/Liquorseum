"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <div className="error-page" role="alert"><h1>페이지를 불러오지 못했습니다.</h1><p>잠시 후 다시 시도해 주세요.</p><button type="button" className="primary-button" onClick={reset}>다시 시도</button></div>;
}
