import { useStudioLanguageAttributes, useStudioTranslation } from "./studioLanguage";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ConfirmDialog } from "../Modals/ConfirmDialog";
import { FiPlus, FiSearch, FiTrash2, FiEdit2, FiLink } from "react-icons/fi";
import {
  Book,
  Chapter,
  StoryKind,
  SlateCustomElement,
} from "../../../../shared/types/books";
import { DraftStore } from "./draftStore";
import { ManuscriptEditor } from "./ManuscriptEditor";
import { getDefaultBookDataItem } from "../../services/bookUtilService";
import { newId, plainText, richTextHtml } from "./manuscript";

export function ChapterElements({
  store,
  chapter,
  kind,
  link,
  onEntity,
  onChapter,
}: {
  store: DraftStore;
  chapter: Chapter;
  kind: StoryKind;
  link: (kind: StoryKind, id: string, remove?: boolean, note?: string) => void;
  onEntity: (kind: StoryKind, id: string) => void;
  onChapter: (id: string) => void;
}) {
  const t = useStudioTranslation();
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState<Book[StoryKind][number] | null>(null);
  const [creationNote, setCreationNote] = useState("");
  const [linking, setLinking] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [details, setDetails] = useState<{
    id: string;
    editing: boolean;
  } | null>(null);
  const book = store.book;
  const singular =
    kind === "characters"
      ? "character"
      : kind === "themes"
        ? "theme"
        : "plotline";
  const associations = chapter.planning?.[kind] || [];
  const linked = book[kind].filter(
    e => !e.isArchived && associations.some(a => a.entityId === e.id),
  );
  const entities = book[kind].filter(e => !e.isArchived);
  const matches = linked.filter(e =>
    `${e.name} ${plainText(e.description)} ${associations.find(a => a.entityId === e.id)?.note || ""}`
      .toLocaleLowerCase()
      .includes(search.toLocaleLowerCase()),
  );
  function update(
    id: string,
    patch: {
      name?: string;
      description?: SlateCustomElement[];
    },
  ) {
    store.edit(b => ({
      ...b,
      [kind]: b[kind].map(e => (e.id === id ? { ...e, ...patch } : e)),
    }));
  }
  return (
    <div className={`cp-elements cp-elements-${kind}`}>
      <header className="cp-elements-header cp-elements-tools">
        <label className="cp-elements-search">
          <FiSearch aria-hidden="true" />
          <input
            type="search"
            aria-label={t("Search {0}", t(kind))}
            placeholder={t("Search {0}…", t(kind))}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </label>
        <button
          className="ws-primary"
          onClick={() => {
            setCreationNote("");
            setCreating({
              ...(getDefaultBookDataItem({
                bookId: book.id,
                type: kind,
              }) as Book[StoryKind][number]),
              id: newId(),
            });
          }}
          aria-haspopup="dialog"
        >
          <FiPlus aria-hidden="true" />{" " + t("Add new") + " "}{singular}
        </button>
        <button className="cp-link-existing" onClick={() => setLinking(true)}>
          <FiLink aria-hidden="true" />{" " + t("Link existing") + " "}{singular}
        </button>
      </header>
      {creating && (
        <EntityDetailsDialog
          entity={creating}
          kind={kind}
          editing
          disabled={!!store.recovery}
          note={creationNote}
          onClose={() => setCreating(null)}
          onUpdate={patch =>
            setCreating(entity => entity && { ...entity, ...patch })
          }
          onNote={setCreationNote}
          onCreate={name => {
            if (store.recovery) return;
            const entity = { ...creating, name };
            store.edit(b => ({ ...b, [kind]: [...b[kind], entity] }));
            link(kind, entity.id, false, creationNote);
            setSearch("");
            setCreating(null);
          }}
          onProfile={() => {}}
          chapters={[]}
          onChapter={onChapter}
        />
      )}
      <div className="cp-element-list" aria-label={t("Chapter {0}", t(kind))}>
        {matches.map(entity => {
          const association = associations.find(a => a.entityId === entity.id)!;
          return (
            <article key={entity.id} className="cp-element">
              <header className="cp-element-header">
                <button
                  className="cp-element-open"
                  aria-haspopup="dialog"
                  onClick={() => setDetails({ id: entity.id, editing: false })}
                >
                  <span className="cp-element-name" dir="auto">
                    {"color" in entity && entity.color && (
                      <i
                        aria-hidden="true"
                        style={{ background: entity.color }}
                      />
                    )}
                    {entity.name}
                  </span>
                  {
                    <span className="cp-element-excerpt" dir="auto">
                      {association.note ||
                        plainText(entity.description) ||
                        t("Add {0} details…", t(singular))}
                    </span>
                  }
                </button>
                <div className="cp-element-actions">
                  <button
                    className="cp-element-edit"
                    aria-label={t("Edit {0}", entity.name)}
                    title={t("Edit {0}", t(singular))}
                    onClick={() => setDetails({ id: entity.id, editing: true })}
                  >
                    <FiEdit2 aria-hidden="true" size={16} />
                  </button>
                  <button
                    className="cp-element-delete"
                    aria-label={t("Remove {0} from chapter", entity.name)}
                    title={t("Remove from this chapter")}
                    onClick={() =>
                      setRemoving({ id: entity.id, name: entity.name })
                    }
                  >
                    <FiTrash2 aria-hidden="true" size={16} />
                  </button>
                </div>
              </header>
            </article>
          );
        })}
      </div>
      {!matches.length && (
        <p className="cp-elements-empty">
          {search
            ? t("No {0} match “{1}”.", t(kind), search)
            : t("No {0} linked yet. Add a new {1} or link one from your book.", t(kind), t(singular))}
        </p>
      )}
      {details &&
        (() => {
          const entity = entities.find(e => e.id === details.id);
          if (!entity) return null;
          return (
            <EntityDetailsDialog
              key={entity.id + String(details.editing)}
              entity={entity}
              kind={kind}
              editing={details.editing}
              disabled={!!store.recovery}
              note={
                associations.find(a => a.entityId === entity.id)?.note || ""
              }
              onClose={() => setDetails(null)}
              onUpdate={patch => update(entity.id, patch)}
              onNote={note => link(kind, entity.id, false, note)}
              onProfile={() => {
                setDetails(null);
                onEntity(kind, entity.id);
              }}
              chapters={book.chapters.filter(
                c =>
                  !c.isArchived &&
                  c.id !== chapter.id &&
                  c.planning?.[kind].some(a => a.entityId === entity.id),
              )}
              onChapter={id => {
                setDetails(null);
                onChapter(id);
              }}
            />
          );
        })()}
      {linking && (
        <LinkEntitiesDialog
          kind={kind}
          entities={entities}
          linkedIds={associations.map(a => a.entityId)}
          disabled={!!store.recovery}
          onClose={() => setLinking(false)}
          onCheck={(id, checked) => {
            if (checked) {
              link(kind, id);
              setSearch("");
            } else {
              link(kind, id, true);
            }
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t("Remove {0} from chapter?", t(singular))}
          message={t("Remove “{0}” from this chapter? This only unlinks the {1}; it remains in your book and other chapters.", removing.name, t(singular))}
          confirmLabel={t("Remove from chapter")}
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            link(kind, removing.id, true);
            setRemoving(null);
          }}
        />
      )}
    </div>
  );
}

function LinkEntitiesDialog({
  kind,
  entities,
  linkedIds,
  disabled,
  onClose,
  onCheck,
}: {
  kind: StoryKind;
  entities: { id: string; name: string }[];
  linkedIds: string[];
  disabled: boolean;
  onClose: () => void;
  onCheck: (id: string, checked: boolean) => void;
}) {
  const t = useStudioTranslation();
  const languageAttributes = useStudioLanguageAttributes();
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState("");
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const element = dialog.current!;
    const overflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);
  const matches = entities.filter(e =>
    e.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );
  return createPortal(
    <dialog
      ref={dialog}
      className="ws cp-link-dialog" {...languageAttributes}
      aria-label={t("Link existing {0}", t(kind))}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={e => e.stopPropagation()}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <header>
        <h2>{t("Link existing") + " "}{kind}</h2>
        <button aria-label={t("Close entity picker")} onClick={onClose}>
          ×
        </button>
      </header>
      <input
        type="search"
        autoFocus
        aria-label={t("Search book {0}", t(kind))}
        placeholder={t("Search {0}…", t(kind))}
        value={search}
        onChange={e => setSearch(e.target.value)}
      />
      <fieldset disabled={disabled} className="cp-link-options">
        {matches.map(entity => (
          <label key={entity.id}>
            <input
              type="checkbox"
              checked={linkedIds.includes(entity.id)}
              onChange={e => onCheck(entity.id, e.target.checked)}
            />
            <span dir="auto">{entity.name}</span>
          </label>
        ))}
        {!matches.length && (
          <p className="ws-muted">
            {search
              ? t("No matching entries.")
              : t("No {0} in this book yet. Create one from the chapter toolbar.", t(kind))}
          </p>
        )}
      </fieldset>
      <footer>
        <span>{linkedIds.length}{" " + t("linked to this chapter")}</span>
        <button className="ws-primary" onClick={onClose}>{t("Done")}</button>
      </footer>
    </dialog>,
    document.body,
  );
}

function EntityDetailsDialog({
  entity,
  kind,
  editing,
  disabled,
  note,
  onClose,
  onUpdate,
  onNote,
  onProfile,
  onCreate,
  chapters,
  onChapter,
}: {
  entity: {
    id: string;
    name: string;
    description: SlateCustomElement[];
  };
  kind: StoryKind;
  editing: boolean;
  disabled: boolean;
  note: string;
  onClose: () => void;
  onUpdate: (patch: {
    name?: string;
    description?: SlateCustomElement[];
  }) => void;
  onNote: (note: string) => void;
  onCreate?: (name: string) => void;
  onProfile: () => void;
  chapters: Chapter[];
  onChapter: (id: string) => void;
}) {
  const t = useStudioTranslation();
  const languageAttributes = useStudioLanguageAttributes();
  const dialog = useRef<HTMLDialogElement>(null);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(entity.name);
  const cancelRename = useRef(false);
  const nameButton = useRef<HTMLButtonElement>(null);
  const singular =
    kind === "characters"
      ? "character"
      : kind === "themes"
        ? "theme"
        : "plotline";
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const element = dialog.current!;
    const overflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      element.close();
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      className="ws cp-link-dialog cp-entity-dialog" {...languageAttributes}
      aria-label={onCreate ? t("Create {0}", t(singular)) : editing ? t("Edit {0}", t(singular)) : `${entity.name} details`}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={e => {
        if (e.key === "Escape") e.stopPropagation();
      }}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <header>
        <div>
          <span className="ws-eyebrow">
            {onCreate
              ? t("CREATE {0}", singular.toUpperCase())
              : editing
                ? t("EDIT {0}", singular.toUpperCase())
                : `${singular.toUpperCase()} DETAILS`}
          </span>
          {editing ? (
            renaming || onCreate ? (
              <input
                className="cp-entity-name-input"
                autoFocus
                dir="auto"
                aria-label={singular + " name"}
                value={nameDraft}
                maxLength={500}
                disabled={disabled}
                onChange={e => setNameDraft(e.target.value)}
                onBlur={() => {
                  if (onCreate) return;
                  if (!cancelRename.current && nameDraft.trim())
                    onUpdate({ name: nameDraft.trim() });
                  cancelRename.current = false;
                  setRenaming(false);
                }}
                onKeyDown={e => {
                  if (onCreate) {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (!disabled && nameDraft.trim()) onCreate(nameDraft.trim());
                    }
                    return;
                  }
                  if (e.key === "Enter" || e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    cancelRename.current = e.key === "Escape";
                    e.currentTarget.blur();
                    requestAnimationFrame(() => nameButton.current?.focus());
                  }
                }}
              />
            ) : (
              <button
                ref={nameButton}
                className="cp-entity-name"
                dir="auto"
                aria-label={"Rename " + singular}
                disabled={disabled}
                onClick={() => {
                  setNameDraft(entity.name);
                  setRenaming(true);
                }}
              >
                {entity.name}
              </button>
            )
          ) : (
            <h2 dir="auto">{entity.name}</h2>
          )}
        </div>
        <button aria-label={t("Close entity details")} onClick={onClose}>
          ×
        </button>
      </header>
      {editing ? (
        <fieldset disabled={disabled}>
          <p className="ws-muted">
            {kind === "characters" ? "Biography" : t("Description")}{" " + t("· shared across the book")}</p>
          <ManuscriptEditor
            key={entity.id}
            label={`${entity.name} description`}
            value={entity.description}
            readOnly={disabled}
            onChange={description => onUpdate({ description })}
          />
          {kind !== "themes" && (
            <label>{t("In this chapter")}<textarea
                dir="auto"
                aria-label={t("{0} chapter contribution", entity.name)}
                value={note}
                maxLength={50000}
                onChange={e => onNote(e.target.value)}
              />
            </label>
          )}
        </fieldset>
      ) : (
        <div className="cp-entity-reading">
          <h3>{kind === "characters" ? "Biography" : t("Description")}</h3>
          {plainText(entity.description).trim() ? (
            <div
              className="ws-prose"
              dir="auto"
              dangerouslySetInnerHTML={{
                __html: richTextHtml(entity.description),
              }}
            />
          ) : (
            <p className="ws-muted">{t("No description yet.")}</p>
          )}
          {kind !== "themes" && (
            <>
              <h3>{t("In this chapter")}</h3>
              <p dir="auto">{note || t("No chapter notes yet.")}</p>
            </>
          )}
        </div>
      )}
      {!!chapters.length && (
        <div className="cp-related">
          <span className="ws-muted">{t("Also in")}</span>
          {chapters.map(c => (
            <button key={c.id} dir="auto" onClick={() => onChapter(c.id)}>
              {c.name}
            </button>
          ))}
        </div>
      )}
      <footer>
        {onCreate ? (
          <>
            <button onClick={onClose}>{t("Cancel")}</button>
            <button
              className="ws-primary"
              disabled={disabled || !nameDraft.trim()}
              onClick={() => onCreate(nameDraft.trim())}
            >{t("Save")}</button>
          </>
        ) : (
          <>
            <button onClick={onProfile}>{t("Open profile")}</button>
            <button className="ws-primary" onClick={onClose}>{t("Done")}</button>
          </>
        )}
      </footer>
    </dialog>,
    document.body,
  );
}
