import type { ProfileRecord } from "@office-town/contract";
import { Copy, LayoutGrid, List, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { navigate, useApp } from "../../store/app-store.ts";
import { type Keep, oneOf, useKept } from "../../store/kept.ts";
import { deleteTemplate, usedText, useTemplates, useTemplateUses } from "../../store/templates.ts";
import { MoreMenu } from "../../ui/ActionMenu.tsx";
import { Avatar } from "../../ui/Avatar.tsx";
import { Button } from "../../ui/Button.tsx";
import { ChoiceMenu } from "../../ui/ChoiceMenu.tsx";
import { ClearFilters } from "../../ui/ClearFilters.tsx";
import { ConfirmDialog } from "../../ui/ConfirmDialog.tsx";
import { NoMatch } from "../../ui/EmptyState.tsx";
import form from "../../ui/Form.module.css";
import { FoldedGuide, useGuideHidden } from "../../ui/Guide.tsx";
import page from "../../ui/Page.module.css";
import { PageHeader } from "../../ui/PageHeader.tsx";
import { SearchBox } from "../../ui/SearchBox.tsx";
import { showToast } from "../../ui/Toast.tsx";
import { ModelTag } from "./ModelTag.tsx";
import { useModels } from "./model-line.ts";
import { modelLine, modelName } from "./model-name.ts";
import { ReviewersSection } from "./ReviewersSection.tsx";
import { draftOf, TemplateDialog, type TemplateDraft } from "./TemplateDialog.tsx";
import styles from "./Templates.module.css";
import { TEMPLATE_STEPS, TemplatesGuide } from "./TemplatesGuide.tsx";

type Sort = "used" | "name" | "new";

const SORTS: { value: Sort; label: string }[] = [
  { value: "used", label: "Most used" },
  { value: "name", label: "Name" },
  { value: "new", label: "Newest" },
];
type Layout = "cards" | "list";
// "free" or an AI app's id; empty for all.
type Filter = string;

const LAYOUT: Keep<Layout> = {
  name: "templates.layout",
  lasts: "saved",
  start: "cards",
  parse: oneOf<Layout>(["cards", "list"]),
};

interface Editing {
  template: ProfileRecord | undefined;
  start: TemplateDraft | undefined;
  // A new key opens a fresh form.
  key: number;
}

function Actions({
  template,
  onEdit,
  onDuplicate,
}: {
  template: ProfileRecord;
  onEdit: () => void;
  onDuplicate: () => void;
}) {
  return (
    <div className={styles.actions}>
      <Button
        className={styles.small}
        onClick={(event) => {
          event.stopPropagation();
          navigate({ name: "new-task", templateId: template.id });
        }}
      >
        Use
      </Button>
      <MoreMenu
        label={`More for ${template.name}`}
        menu={() => ({
          actions: [
            { label: "Edit", icon: Pencil, run: onEdit },
            { label: "Duplicate", icon: Copy, run: onDuplicate },
            {
              label: "Delete",
              icon: Trash2,
              danger: true,
              dialog: (props) => (
                <ConfirmDialog
                  {...props}
                  title={`Delete “${template.name}”?`}
                  description="Its instructions are lost. This cannot be undone."
                  confirmLabel="Delete template"
                  danger
                  onConfirm={() =>
                    deleteTemplate(template.id).then(() => showToast(`Deleted “${template.name}”`))
                  }
                />
              ),
            },
          ],
        })}
      />
    </div>
  );
}

export function TemplatesView() {
  const harnesses = useApp((state) => state.harnesses);
  const templates = useTemplates();
  const uses = useTemplateUses();
  const all = templates ?? [];
  const modelsOf = useModels(all.map((template) => template.settings));
  const free = (settings: ProfileRecord["settings"]) =>
    modelsOf(settings)?.find((model) => model.id === settings.model)?.access === "free";
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("");
  const [sort, setSort] = useState<Sort>("used");
  const [layout, chooseLayout] = useKept(LAYOUT);
  const [editing, setEditing] = useState<Editing>();
  const [guideHidden, setGuideHidden] = useGuideHidden("templates");
  const open = (template: ProfileRecord | undefined, start?: TemplateDraft) =>
    setEditing({ template, start, key: (editing?.key ?? 0) + 1 });

  const apps = harnesses.filter((known) =>
    all.some((template) => template.settings.harness === known.harness),
  );
  const anyFree = all.some((template) => free(template.settings));
  const words = query.trim().toLowerCase();
  const shown = all
    .filter((template) => {
      const line = modelLine(template.settings, harnesses, modelsOf(template.settings));
      const text = `${template.name} ${template.role} ${line}`.toLowerCase();
      if (words !== "" && !text.includes(words)) return false;
      if (filter === "free") return free(template.settings);
      return filter === "" || template.settings.harness === filter;
    })
    .toSorted((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : sort === "new"
          ? b.createdAt.localeCompare(a.createdAt)
          : (uses?.[b.id] ?? 0) - (uses?.[a.id] ?? 0) || a.name.localeCompare(b.name),
    );

  // Tools show only once they have something to act on; Cards or List past 20.
  const many = all.length > 20;
  const shownLayout = many ? layout : "cards";
  const filters: { value: Filter; label: string }[] = [
    { value: "", label: "All" },
    ...apps.map((known) => ({ value: known.harness, label: known.name })),
    ...(anyFree ? [{ value: "free", label: "Free models" }] : []),
  ];
  const actions = (template: ProfileRecord) => (
    <Actions
      template={template}
      onEdit={() => open(template)}
      onDuplicate={() => open(undefined, { ...draftOf(template), name: `${template.name} copy` })}
    />
  );

  return (
    <section className={page.page} aria-labelledby="templates-title">
      <div className={styles.page}>
        <PageHeader
          id="templates-title"
          title="Templates"
          lead="Saved agent setups and reviewers you can reuse."
        />

        {templates === undefined ? null : all.length === 0 && !guideHidden ? (
          <TemplatesGuide onHide={() => setGuideHidden(true)} />
        ) : (
          <FoldedGuide title="How templates work" steps={TEMPLATE_STEPS} />
        )}

        {/* Templates and Reviewers are two matching sections: a heading with its count and button,
            then the list or a small empty box, so an empty page has no gap in the middle. */}
        <section className={styles.section} aria-labelledby="agent-templates-title">
          <div className={styles.sectionHead}>
            <div>
              <h2 id="agent-templates-title" className={styles.sectionTitle}>
                Agent templates
              </h2>
              {templates === undefined || all.length === 0 ? null : (
                <p className={form.hint}>
                  {shown.length === all.length
                    ? `${all.length} ${all.length === 1 ? "template" : "templates"}`
                    : `${shown.length} of ${all.length} templates`}
                </p>
              )}
            </div>
            <div className={styles.headActions}>
              <Button variant="primary" onClick={() => open(undefined)}>
                <Plus size={14} aria-hidden />
                New template
              </Button>
            </div>
          </div>
          {all.length === 0 ? null : (
            <div className={styles.tools}>
              {all.length >= 8 || query !== "" ? (
                <SearchBox
                  value={query}
                  onChange={(value) => setQuery(value)}
                  label="Search templates"
                  placeholder="Search templates by name or job"
                />
              ) : null}
              {filters.length <= 2 && filter === "" ? null : (
                <fieldset className={`${form.row} ${form.group}`}>
                  <legend className="visually-hidden">Filter by provider</legend>
                  {filters.map((choice) => (
                    <button
                      key={choice.value}
                      type="button"
                      className={form.chip}
                      aria-pressed={filter === choice.value}
                      onClick={() => setFilter(choice.value)}
                    >
                      {choice.label}
                    </button>
                  ))}
                </fieldset>
              )}
              <ClearFilters
                shown={query !== "" || filter !== ""}
                onClear={() => {
                  setQuery("");
                  setFilter("");
                }}
              />
              <div className={styles.toolsEnd}>
                {many ? (
                  <fieldset className={`${styles.segment} ${form.group}`}>
                    <legend className="visually-hidden">View as</legend>
                    <button
                      type="button"
                      aria-pressed={layout === "cards"}
                      onClick={() => chooseLayout("cards")}
                    >
                      <LayoutGrid size={14} aria-hidden />
                      Cards
                    </button>
                    <button
                      type="button"
                      aria-pressed={layout === "list"}
                      onClick={() => chooseLayout("list")}
                    >
                      <List size={14} aria-hidden />
                      List
                    </button>
                  </fieldset>
                ) : null}
                {all.length < 2 ? null : (
                  <ChoiceMenu label="Sort" value={sort} choices={SORTS} onChange={setSort} />
                )}
              </div>
            </div>
          )}

          {templates === undefined ? null : all.length === 0 ? (
            <div className={styles.empty}>
              <strong>No templates yet</strong>
              <span className={form.hint}>
                Save an agent's setup to reuse it in tasks and teams.
              </span>
            </div>
          ) : (
            <div className={styles.results}>
              {shown.length === 0 ? (
                <NoMatch title="No templates match" />
              ) : shownLayout === "cards" ? (
                <ul className={styles.grid} aria-label="Templates">
                  {shown.map((template) => (
                    <li key={template.id} className={styles.card}>
                      <button
                        type="button"
                        className={styles.cardBody}
                        aria-label={`Edit ${template.name}`}
                        onClick={() => open(template)}
                      >
                        <span className={styles.cardTop}>
                          <Avatar name={template.name} colour={template.colour} size={32} />
                          <span className={styles.cardText}>
                            <strong>{template.name}</strong>
                            <span className={styles.job}>
                              {template.role || "No job written yet"}
                            </span>
                          </span>
                        </span>
                        <span className={styles.overview}>
                          <ModelTag
                            settings={template.settings}
                            models={modelsOf(template.settings)}
                          />
                        </span>
                      </button>
                      <div className={styles.cardFoot}>
                        <span className={form.hint}>
                          {usedText(uses === undefined ? undefined : (uses[template.id] ?? 0))}
                        </span>
                        {actions(template)}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Template</th>
                        <th>Model</th>
                        <th>Provider</th>
                        <th>Used for</th>
                        <th>
                          <span className="visually-hidden">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((template) => (
                        <tr key={template.id} onClick={() => open(template)}>
                          <td>
                            <span className={styles.who}>
                              <Avatar name={template.name} colour={template.colour} size={24} />
                              <span className={styles.cardText}>
                                <strong>{template.name}</strong>
                                <span className={form.hint}>{template.role}</span>
                              </span>
                            </span>
                          </td>
                          <td>
                            {modelName(modelsOf(template.settings), template.settings.model) ??
                              "Default model"}
                          </td>
                          <td>
                            {harnesses.find((known) => known.harness === template.settings.harness)
                              ?.name ?? template.settings.harness}
                          </td>
                          <td className={form.hint}>
                            {usedText(uses === undefined ? undefined : (uses[template.id] ?? 0))}
                          </td>
                          <td>{actions(template)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
        <ReviewersSection />
      </div>
      {editing === undefined ? null : (
        <TemplateDialog
          key={editing.key}
          template={editing.template}
          start={editing.start}
          open
          onOpenChange={(next) => {
            if (!next) setEditing(undefined);
          }}
        />
      )}
    </section>
  );
}
