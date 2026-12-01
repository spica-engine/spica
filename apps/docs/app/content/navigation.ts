export interface NavGroup {
  title: string;
  pages: string[];
}

export interface NavSection {
  id: string;
  title: string;
  description: string;
  groups: NavGroup[];
}

export const navigation: NavSection[] = [
  {
    id: "get-started",
    title: "Get started",
    description: "Learn what Spica is and launch your first project in minutes.",
    groups: [
      {
        title: "Get started",
        pages: [
          "get-started/introduction",
          "get-started/quickstart",
          "get-started/core-concepts",
          "get-started/architecture"
        ]
      },
      {
        title: "AI agents",
        pages: ["ai/mcp-server", "ai/docs-for-agents"]
      }
    ]
  },
  {
    id: "build",
    title: "Build",
    description: "Model data, write functions, secure access and store files with the Spica API.",
    groups: [
      {
        title: "Buckets",
        pages: [
          "buckets",
          "buckets/schema",
          "buckets/data-api",
          "buckets/querying",
          "buckets/rules",
          "buckets/realtime",
          "buckets/history",
          "buckets/graphql",
          "buckets/advanced"
        ]
      },
      {
        title: "Functions",
        pages: [
          "functions",
          "functions/http",
          "functions/bucket-and-database",
          "functions/schedule",
          "functions/other-triggers",
          "functions/dependencies",
          "functions/environment",
          "functions/logs",
          "functions/tracing",
          "functions/runtime",
          "functions/best-practices"
        ]
      },
      {
        title: "Authentication & access",
        pages: [
          "auth",
          "auth/identities",
          "auth/users",
          "auth/tokens",
          "auth/api-keys",
          "auth/policies",
          "auth/strategies",
          "auth/two-factor",
          "auth/security"
        ]
      },
      {
        title: "Storage",
        pages: ["storage"]
      },
      {
        title: "Platform",
        pages: [
          "platform/env-vars-and-secrets",
          "platform/webhooks",
          "platform/dashboards",
          "platform/activity",
          "platform/config",
          "platform/mailer-and-sms",
          "platform/observability",
          "platform/batch",
          "platform/assets",
          "platform/replication"
        ]
      }
    ]
  },
  {
    id: "panel",
    title: "Panel",
    description: "Tour the admin panel your team uses to manage content and configuration.",
    groups: [
      {
        title: "Admin panel",
        pages: [
          "panel",
          "panel/buckets",
          "panel/functions",
          "panel/access",
          "panel/storage",
          "panel/dashboards",
          "panel/webhooks",
          "panel/secrets-and-variables",
          "panel/config",
          "panel/observability",
          "panel/diagram"
        ]
      }
    ]
  },
  {
    id: "cli",
    title: "CLI",
    description: "Run local projects and manage Spica resources as code with @spica/cli.",
    groups: [
      {
        title: "Spica CLI",
        pages: ["cli", "cli/contexts", "cli/local-projects"]
      },
      {
        title: "Resources as code",
        pages: ["cli/resources-as-code", "cli/values", "cli/assets", "cli/project-sync", "cli/orm"]
      },
      {
        title: "Reference",
        pages: ["cli/reference"]
      }
    ]
  },
  {
    id: "devkit",
    title: "Devkit",
    description: "Typed JavaScript packages for talking to Spica from functions, apps and tests.",
    groups: [
      {
        title: "Devkit",
        pages: [
          "devkit",
          "devkit/bucket",
          "devkit/auth",
          "devkit/identity",
          "devkit/storage",
          "devkit/database",
          "devkit/sync",
          "devkit/testing"
        ]
      }
    ]
  },
  {
    id: "self-hosting",
    title: "Self-hosting",
    description: "Deploy, configure and operate Spica with Docker or Kubernetes.",
    groups: [
      {
        title: "Deploy",
        pages: [
          "self-hosting",
          "self-hosting/docker",
          "self-hosting/kubernetes",
          "self-hosting/databases"
        ]
      },
      {
        title: "Reference",
        pages: ["self-hosting/configuration", "self-hosting/helm-values"]
      },
      {
        title: "Operate",
        pages: ["self-hosting/production-checklist"]
      }
    ]
  },
  {
    id: "recipes",
    title: "Recipes",
    description: "End-to-end scenarios that combine Spica features to solve real problems.",
    groups: [
      {
        title: "Recipes",
        pages: [
          "recipes",
          "recipes/headless-cms-blog",
          "recipes/user-signup-verification",
          "recipes/welcome-email",
          "recipes/scheduled-cleanup",
          "recipes/ci-cd-github-actions",
          "recipes/e2e-testing",
          "recipes/s3-media-uploads"
        ]
      }
    ]
  }
];

export function orderedSlugs(sections: NavSection[] = navigation): string[] {
  return sections.flatMap(section => section.groups.flatMap(group => group.pages));
}

export function findSection(
  slug: string,
  sections: NavSection[] = navigation
): NavSection | undefined {
  return sections.find(section => section.groups.some(group => group.pages.includes(slug)));
}
