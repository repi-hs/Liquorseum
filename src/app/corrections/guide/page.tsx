import Link from "next/link";

export const metadata = { title: "정보 정정 요청 안내" };

export default function CorrectionGuide() {
  return <section className="form-container correction-guide">
    <h1>정보 정정 요청 안내</h1>
    <p className="correction-intro">정정할 미니어처를 먼저 찾아 주세요. 상세 화면의 ‘정보 정정 요청’에서 요청을 보낼 수 있습니다.</p>
    <Link className="primary-button" href="/search">미니어처 찾기</Link>
  </section>;
}
