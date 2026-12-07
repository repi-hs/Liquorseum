import { CatalogCheckmark } from "./CatalogCheckmark";

export function CatalogActivity({ wishCount, collectionCount, isWished, isCollected }: {
  wishCount: number; collectionCount: number; isWished: boolean; isCollected: boolean;
}) {
  return <div className="catalog-activity">
    <div className="catalog-counts">
      <span title={`찜 ${wishCount}명`}>
        <span aria-hidden="true" className={isWished ? "catalog-wished" : undefined}>☆</span>
        <span className="sr-only">찜 </span>{wishCount}<span className="sr-only">명</span>
      </span>
      <span title={`소장 ${collectionCount}명`}>
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" className={isCollected ? "catalog-collected" : undefined}>
          <circle cx="12" cy="12" r="11" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <CatalogCheckmark />
        </svg>
        <span className="sr-only">소장 </span>{collectionCount}<span className="sr-only">명</span>
      </span>
    </div>
    {(isWished || isCollected) && <div className="catalog-personal-status">
      {isWished && <span className="collection-badge">찜</span>}
      {isCollected && <span className="collection-badge">소장 중</span>}
    </div>}
  </div>;
}
