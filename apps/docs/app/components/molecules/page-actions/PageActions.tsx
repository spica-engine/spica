import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FileText,
  Link2,
  MessageCircle,
  Sparkles
} from "lucide-react";
import {DropdownMenu} from "radix-ui";
import type {ReactNode} from "react";
import {useClipboard} from "~/hooks/useClipboard";
import {absoluteUrl, fetchPageMarkdown, markdownPath} from "~/lib/markdown";
import styles from "./PageActions.module.scss";

interface PageActionsProps {
  slug: string;
}

function assistantPrompt(slug: string) {
  return `Read ${absoluteUrl(markdownPath(slug))} so I can ask questions about it.`;
}

export function PageActions({slug}: PageActionsProps) {
  const page = useClipboard();
  const link = useClipboard();

  const copyLabel =
    page.status == "copied" ? "Copied" : page.status == "failed" ? "Copy failed" : "Copy page";

  return (
    <div className={styles.actions}>
      <button
        type="button"
        className={styles.primary}
        onClick={() => page.copy(() => fetchPageMarkdown(slug))}
        aria-live="polite"
      >
        {page.copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copyLabel}
      </button>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger className={styles.toggle} aria-label="More page actions">
          <ChevronDown aria-hidden="true" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content className={styles.menu} align="end" sideOffset={6}>
            <MenuItem
              icon={<Copy />}
              title="Copy page"
              description="Copy this page as Markdown for LLMs"
              onSelect={() => page.copy(() => fetchPageMarkdown(slug))}
            />
            <MenuItem
              icon={<FileText />}
              title="View as Markdown"
              description="Open this page as plain text"
              onSelect={() => window.open(markdownPath(slug), "_blank", "noopener")}
              external
            />
            <MenuItem
              icon={link.copied ? <Check /> : <Link2 />}
              title={link.copied ? "Link copied" : "Copy Markdown link"}
              description="Share the Markdown URL with an agent"
              onSelect={event => {
                event.preventDefault();
                link.copy(absoluteUrl(markdownPath(slug)));
              }}
            />
            <DropdownMenu.Separator className={styles.separator} />
            <MenuItem
              icon={<Sparkles />}
              title="Open in Claude"
              description="Ask questions about this page"
              onSelect={() =>
                window.open(
                  `https://claude.ai/new?q=${encodeURIComponent(assistantPrompt(slug))}`,
                  "_blank",
                  "noopener"
                )
              }
              external
            />
            <MenuItem
              icon={<MessageCircle />}
              title="Open in ChatGPT"
              description="Ask questions about this page"
              onSelect={() =>
                window.open(
                  `https://chatgpt.com/?hints=search&q=${encodeURIComponent(assistantPrompt(slug))}`,
                  "_blank",
                  "noopener"
                )
              }
              external
            />
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}

interface MenuItemProps {
  icon: ReactNode;
  title: string;
  description: string;
  external?: boolean;
  onSelect: (event: Event) => void;
}

function MenuItem({icon, title, description, external, onSelect}: MenuItemProps) {
  return (
    <DropdownMenu.Item className={styles.item} onSelect={onSelect}>
      <span className={styles.itemIcon} aria-hidden="true">
        {icon}
      </span>
      <span className={styles.itemText}>
        <span className={styles.itemTitle}>
          {title}
          {external && <ExternalLink className={styles.externalIcon} aria-hidden="true" />}
        </span>
        <span className={styles.itemDescription}>{description}</span>
      </span>
    </DropdownMenu.Item>
  );
}
