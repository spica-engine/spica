import {Command} from "cmdk";
import {CornerDownLeft, FileText, Hash, Search} from "lucide-react";
import {Dialog} from "radix-ui";
import {useDeferredValue, useEffect, useState} from "react";
import {useNavigate} from "react-router";
import {getPage, navigation, sectionHref} from "~/content/pages";
import {highlight, loadSearchIndex, search, type SearchHit} from "~/lib/search";
import {Kbd} from "../../atoms/kbd/Kbd";
import styles from "./SearchDialog.module.scss";

interface SearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function Highlighted({text, terms}: {text: string; terms: string[]}) {
  return (
    <>
      {highlight(text, terms).map((part, index) =>
        part.match ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>
      )}
    </>
  );
}

export function SearchDialog({open, onOpenChange}: SearchDialogProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query.trim());
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [selected, setSelected] = useState("");

  useEffect(() => {
    if (open) {
      loadSearchIndex().catch(() => setState("error"));
    }
  }, [open]);

  useEffect(() => {
    if (!deferredQuery) {
      setHits([]);
      setSelected(navigation[0].id);
      setState("idle");
      return;
    }
    let cancelled = false;
    setState("loading");
    search(deferredQuery)
      .then(results => {
        if (!cancelled) {
          setHits(results);
          setSelected(results[0]?.id ?? "");
          setState("idle");
        }
      })
      .catch(() => !cancelled && setState("error"));
    return () => {
      cancelled = true;
    };
  }, [deferredQuery]);

  const go = (to: string) => {
    onOpenChange(false);
    setQuery("");
    navigate(to);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.dialog} aria-describedby={undefined}>
          <Dialog.Title className="visually-hidden">Search documentation</Dialog.Title>
          <Command
            shouldFilter={false}
            loop
            value={selected}
            onValueChange={setSelected}
            className={styles.command}
            label="Search documentation"
          >
            <div className={styles.inputRow}>
              <Search className={styles.inputIcon} aria-hidden="true" />
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder="Search buckets, functions, CLI flags…"
                className={styles.input}
              />
              <Kbd>Esc</Kbd>
            </div>
            <Command.List className={styles.list}>
              {state == "error" && <p className={styles.empty}>Search is unavailable right now.</p>}
              {deferredQuery && state != "error" && (
                <Command.Empty className={styles.empty}>
                  No results for “{deferredQuery}”.
                </Command.Empty>
              )}
              {!deferredQuery && (
                <Command.Group heading="Sections" className={styles.group}>
                  {navigation.map(section => (
                    <Command.Item
                      key={section.id}
                      value={section.id}
                      onSelect={() => go(sectionHref(section))}
                      className={styles.item}
                    >
                      <FileText className={styles.itemIcon} aria-hidden="true" />
                      <span className={styles.itemText}>
                        <span className={styles.itemTitle}>{section.title}</span>
                        <span className={styles.itemExcerpt}>{section.description}</span>
                      </span>
                      <CornerDownLeft className={styles.enter} aria-hidden="true" />
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {hits.length > 0 && (
                <Command.Group heading="Results" className={styles.group}>
                  {hits.map(hit => (
                    <Command.Item
                      key={hit.id}
                      value={hit.id}
                      onSelect={() => go(`/${hit.slug}${hit.anchor ? `#${hit.anchor}` : ""}`)}
                      className={styles.item}
                    >
                      {hit.anchor ? (
                        <Hash className={styles.itemIcon} aria-hidden="true" />
                      ) : (
                        <FileText className={styles.itemIcon} aria-hidden="true" />
                      )}
                      <span className={styles.itemText}>
                        <span className={styles.itemTitle}>
                          <span>
                            <Highlighted text={hit.heading} terms={hit.terms} />
                          </span>
                          {hit.anchor && (
                            <span className={styles.itemPage}>
                              {getPage(hit.slug)?.sidebarTitle ?? hit.pageTitle}
                            </span>
                          )}
                        </span>
                        <span className={styles.itemExcerpt}>
                          <Highlighted text={hit.excerpt} terms={hit.terms} />
                        </span>
                      </span>
                      <CornerDownLeft className={styles.enter} aria-hidden="true" />
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
            </Command.List>
            <div className={styles.footer}>
              <span>
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd> to navigate
              </span>
              <span>
                <Kbd>↵</Kbd> to open
              </span>
            </div>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function useSearchShortcut(onOpen: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "");
      if ((event.key == "k" && (event.metaKey || event.ctrlKey)) || (event.key == "/" && !typing)) {
        event.preventDefault();
        onOpen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpen]);
}
