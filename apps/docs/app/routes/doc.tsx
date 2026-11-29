import {SquarePen} from "lucide-react";
import {data} from "react-router";
import {Breadcrumbs} from "~/components/molecules/breadcrumbs/Breadcrumbs";
import {PageActions} from "~/components/molecules/page-actions/PageActions";
import {PrevNext} from "~/components/molecules/prev-next/PrevNext";
import {TableOfContents} from "~/components/organisms/table-of-contents/TableOfContents";
import {DocsLayout} from "~/components/templates/docs-layout/DocsLayout";
import {getLoadedPageModule, getPage, loadPageModule, locatePage} from "~/content/pages";
import {mdxComponents} from "~/lib/mdx-components";
import {pageMeta} from "~/lib/seo";
import {DOCS_SOURCE_URL} from "~/lib/site";
import prose from "~/styles/prose.module.scss";
import type {Route} from "./+types/doc";
import styles from "./doc.module.scss";

async function loadDoc(splat: string | undefined) {
  const slug = (splat ?? "").replace(/^\/+|\/+$/g, "");
  const page = getPage(slug);
  if (!page) {
    throw data("Page not found", {status: 404});
  }
  await loadPageModule(page);
  return {slug};
}

export function loader({params}: Route.LoaderArgs) {
  return loadDoc(params["*"]);
}

export function clientLoader({params}: Route.ClientLoaderArgs) {
  return loadDoc(params["*"]);
}

export function meta({loaderData}: Route.MetaArgs) {
  const page = loaderData ? getPage(loaderData.slug) : undefined;
  return pageMeta({
    title: page?.title,
    description: page?.description,
    path: page ? `/${page.slug}` : "/"
  });
}

export default function DocPage({loaderData}: Route.ComponentProps) {
  const page = getPage(loaderData.slug)!;
  const {default: Content} = getLoadedPageModule(page.slug);
  const {section, group, previous, next} = locatePage(page.slug);

  return (
    <DocsLayout
      section={section}
      activeSlug={page.slug}
      aside={<TableOfContents headings={page.headings} />}
    >
      <article className={styles.article}>
        <header className={styles.header}>
          <div className={styles.topline}>
            <Breadcrumbs items={[section?.title ?? "", group?.title ?? ""]} />
            <PageActions slug={page.slug} />
          </div>
          <h1 className={styles.title}>{page.title}</h1>
          <p className={styles.description}>{page.description}</p>
        </header>
        <div className={prose.prose}>
          <Content components={mdxComponents} />
        </div>
        <footer className={styles.footer}>
          <a
            href={`${DOCS_SOURCE_URL}/${page.file}`}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.edit}
          >
            <SquarePen aria-hidden="true" />
            Edit this page on GitHub
          </a>
        </footer>
        <PrevNext previous={previous} next={next} />
      </article>
    </DocsLayout>
  );
}
