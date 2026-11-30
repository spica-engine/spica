import type {ReactNode} from "react";
import {Footer} from "../../organisms/footer/Footer";
import {Header} from "../../organisms/header/Header";

export function LandingLayout({children}: {children: ReactNode}) {
  return (
    <>
      <Header />
      <main id="main-content">{children}</main>
      <Footer />
    </>
  );
}
