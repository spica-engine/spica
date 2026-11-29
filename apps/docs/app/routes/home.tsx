import {
  Bot,
  Boxes,
  Database,
  HardDrive,
  LayoutDashboard,
  Package,
  Server,
  ShieldCheck,
  Terminal,
  Workflow,
  Zap
} from "lucide-react";
import {Link} from "react-router";
import {FeatureGrid, type Feature} from "~/components/organisms/feature-grid/FeatureGrid";
import {Hero} from "~/components/organisms/hero/Hero";
import {LandingLayout} from "~/components/templates/landing-layout/LandingLayout";
import {pageMeta} from "~/lib/seo";
import styles from "./home.module.scss";

export function meta() {
  return pageMeta({path: "/"});
}

const BUILD: Feature[] = [
  {
    title: "Buckets",
    description:
      "Model data with JSON schemas and get REST, GraphQL and realtime APIs with rules, history and localization.",
    href: "/buckets",
    icon: Database
  },
  {
    title: "Functions",
    description:
      "Run Node.js code on HTTP requests, data changes, schedules, system events, gRPC or RabbitMQ messages.",
    href: "/functions",
    icon: Zap
  },
  {
    title: "Authentication & access",
    description:
      "Identities, end users, API keys, OAuth/SAML strategies, 2FA and fine-grained policies.",
    href: "/auth",
    icon: ShieldCheck
  },
  {
    title: "Storage",
    description:
      "Upload, transform and serve files from local disk, Amazon S3 or Google Cloud Storage.",
    href: "/storage",
    icon: HardDrive
  },
  {
    title: "Platform",
    description:
      "Webhooks, dashboards, activity stream, environment variables, secrets, mailer and observability.",
    href: "/platform/env-vars-and-secrets",
    icon: Workflow
  },
  {
    title: "Admin panel",
    description:
      "A back office for developers and content editors: data entry, function editor, policies and more.",
    href: "/panel",
    icon: LayoutDashboard
  }
];

const TOOLS: Feature[] = [
  {
    title: "CLI",
    description:
      "Start local projects with Docker and manage buckets, functions and policies as code.",
    href: "/cli",
    icon: Terminal
  },
  {
    title: "Devkit",
    description:
      "Typed packages for buckets, auth, identity, storage, database, sync and e2e testing.",
    href: "/devkit",
    icon: Package
  },
  {
    title: "Self-hosting",
    description:
      "Run Spica with Docker or Kubernetes using the Helm chart, on MongoDB or PostgreSQL.",
    href: "/self-hosting",
    icon: Server
  },
  {
    title: "Recipes",
    description:
      "End-to-end scenarios: a headless CMS, sign-up flows, scheduled jobs, CI/CD and testing.",
    href: "/recipes",
    icon: Boxes
  }
];

export default function Home() {
  return (
    <LandingLayout>
      <Hero />
      <FeatureGrid
        title="Build with Spica"
        subtitle="Everything a backend needs, available through one API and one admin panel."
        features={BUILD}
        columns={3}
      />
      <FeatureGrid
        title="Tools & operations"
        subtitle="Automate your workflow and run Spica wherever you deploy."
        features={TOOLS}
      />
      <section className={styles.agents}>
        <div className={styles.agentsInner}>
          <span className={styles.agentsIcon}>
            <Bot aria-hidden="true" />
          </span>
          <div>
            <h2 className={styles.agentsTitle}>Built for AI agents</h2>
            <p className={styles.agentsText}>
              Connect Claude, Cursor or VS Code to your instance with the{" "}
              <Link to="/ai/mcp-server">Spica MCP server</Link>, so agents can design buckets, write
              functions and read logs for you. Every page here also has a <strong>Copy page</strong>{" "}
              button and a <code>.md</code> version, and{" "}
              <a href={`${import.meta.env.BASE_URL}llms.txt`}>llms.txt</a> indexes them all.
            </p>
          </div>
        </div>
      </section>
    </LandingLayout>
  );
}
