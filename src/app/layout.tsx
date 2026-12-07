import type { Metadata } from "next";
import Link from "next/link";
import { getUser } from "@/lib/auth";
import { logoutAction } from "./auth-actions";
import { Footer } from "@/components/Footer";
import { HeaderMenu } from "@/components/HeaderMenu";
import { CatalogPageContent } from "@/components/CatalogPageContent";
import { PageScrollbar } from "@/components/PageScrollbar";
import { AdminTools } from "@/components/AdminTools";
import "./globals.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { default: "Liquorseum", template: "%s | Liquorseum" },
  description: "미니어처 주류 컬렉션 아카이브 Liquorseum",
  icons: { icon: "/brand/favicon.png" },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  const admin = user?.isAdmin;
  return <html lang="ko"><body>
    <link rel="stylesheet" href="/dropdown-scrollbar.css" precedence="default" />
    <div className="wrapper" id="page-content">
    <header className="navbar"><Link href="/" className="logo-container" aria-label="Liquorseum 홈"><img src="/brand/logo.png" alt="Liquorseum" className="logo-image" /></Link>
      <HeaderMenu>
        {user ? <>
          {admin && <span className="menu-item">
            <Link href="/items/new">Add&nbsp;Item</Link>
            <span className="menu-separator" aria-hidden="true">/</span>
          </span>}
          <span className="menu-item">
            <Link href="/collection">마이페이지</Link>
            <span className="menu-separator" aria-hidden="true">/</span>
          </span>
          <span className="menu-item menu-account">
            <span className="menu-username" title={user.username}>{user.username}</span>
            <span className="menu-separator" aria-hidden="true">/</span>
          </span>
          <form action={logoutAction} className="inline-form"><button type="submit">Logout</button></form>
        </> : <Link href="/login">Login</Link>}
      </HeaderMenu>
    </header>
    <CatalogPageContent>{children}</CatalogPageContent>
    <Footer isAdmin={Boolean(admin)} isLoggedIn={Boolean(user)} />
  </div>{admin && <AdminTools />}<PageScrollbar /></body></html>;
}
