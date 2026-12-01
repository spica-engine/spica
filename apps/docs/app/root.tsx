import "@fontsource-variable/dm-sans";
import "@fontsource-variable/jetbrains-mono";
import "./styles/global.scss";

import type {ReactNode} from "react";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  type LinksFunction
} from "react-router";
import {NotFound} from "./components/organisms/not-found/NotFound";
import {DocsLayout} from "./components/templates/docs-layout/DocsLayout";
import {themeInitScript} from "./lib/theme";
import type {Route} from "./+types/root";

export const links: LinksFunction = () => [
  {rel: "icon", href: `${import.meta.env.BASE_URL}favicon.ico`, sizes: "48x48"},
  {rel: "apple-touch-icon", href: `${import.meta.env.BASE_URL}brand/spica-mark-192.png`},
  {
    rel: "alternate",
    type: "text/plain",
    href: `${import.meta.env.BASE_URL}llms.txt`,
    title: "llms.txt"
  }
];

export function Layout({children}: {children: ReactNode}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#1c1c50" />
        <script dangerouslySetInnerHTML={{__html: themeInitScript}} />
        <Meta />
        <Links />
      </head>
      <body>
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({error}: Route.ErrorBoundaryProps) {
  if (isRouteErrorResponse(error) && error.status == 404) {
    return (
      <DocsLayout>
        <NotFound />
      </DocsLayout>
    );
  }

  const message = error instanceof Error ? error.message : "Unknown error";
  return (
    <DocsLayout>
      <NotFound title="Something went wrong" message={message} />
    </DocsLayout>
  );
}
