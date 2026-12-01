import type {AnchorHTMLAttributes} from "react";
import {Link} from "react-router";

export function isExternalHref(href: string) {
  return /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//");
}

function isStaticFile(href: string) {
  return /\.[a-z0-9]+$/i.test(href.split(/[?#]/)[0]);
}

export function SmartLink({
  href = "",
  children,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement>) {
  if (isStaticFile(href) && !isExternalHref(href)) {
    return (
      <a href={`${import.meta.env.BASE_URL}${href.replace(/^\//, "")}`} {...props}>
        {children}
      </a>
    );
  }

  if (href.startsWith("#")) {
    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  }

  if (isExternalHref(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
        {children}
      </a>
    );
  }

  return (
    <Link to={href} prefetch="intent" {...props}>
      {children}
    </Link>
  );
}
