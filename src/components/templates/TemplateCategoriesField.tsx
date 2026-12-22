import { useTranslation } from 'react-i18next';
import { X } from '../../lib/emeraldIconSet';
import { HeadAddPill } from '../ui/PageHead';
import Dropdown from '../ui/Dropdown';
import SidebarSection, { RowIcon, SidebarEmpty } from '../sidebar/fields/SidebarSection';
import { useCategoryStore } from '../../store/categoryStore';
import { useTemplateStore } from '../../store/templateStore';
import type { TemplateCategoryChanges } from '../../store/draftStore';
import { categoryLabel } from '../../lib/categories';
import { activeTemplate } from '../../lib/blocks/templates';
import { templateLabel } from '../../lib/blocks/blockAttrs';
import type { Category } from '../../types';

const without = (ids: string[], id: string) => ids.filter((x) => x !== id);
const adding = (ids: string[], id: string) => [...ids, id].sort();

interface Assignment {
  templateId: string;
  changes: TemplateCategoryChanges;
  onChange: (changes: TemplateCategoryChanges) => void;
}

/**
 * The categories whose new entries start with a template: the live state
 * (`categories.template_id`, as the Templates view and the category dialog
 * set it) with the page's own changes on top; those are part of the page's
 * draft, saved with "Done". Toggling back takes a change out again instead of
 * adding the opposite one.
 */
function useAssignment({ templateId, changes, onChange }: Assignment) {
  const categories = useCategoryStore((s) => s.categories);
  const ticked = (cat: Category) =>
    changes.add.includes(cat.id) || (cat.template_id === templateId && !changes.remove.includes(cat.id));
  const toggle = (cat: Category) => {
    const { add, remove } = changes;
    if (ticked(cat)) {
      onChange(add.includes(cat.id) ? { add: without(add, cat.id), remove } : { add, remove: adding(remove, cat.id) });
    } else {
      onChange(remove.includes(cat.id) ? { add, remove: without(remove, cat.id) } : { add: adding(add, cat.id), remove });
    }
  };
  return {
    assigned: categories.filter(ticked),
    free: categories.filter((cat) => !ticked(cat)),
    toggle,
  };
}

/**
 * In a template's head, the line under its name (Z49, way B): "Assigned:",
 * each category a box with its "×", and "+ Category", whose menu offers the
 * others — one starting with another template names it, since choosing it
 * here takes it over.
 */
export function TemplateCategoriesHead(props: Assignment) {
  const { t } = useTranslation();
  const templates = useTemplateStore((s) => s.templates);
  const { assigned, free, toggle } = useAssignment(props);
  const otherOf = (cat: Category) => {
    const other = cat.template_id === props.templateId ? undefined : activeTemplate(templates, cat.template_id);
    return other ? t('templates.startsInOther', { name: templateLabel(t, other) }) : undefined;
  };
  // A vault without categories has nothing to assign: no lead standing alone.
  if (assigned.length === 0 && free.length === 0) return null;
  return (
    <>
      <span className="entry-head-lead">{t('templates.assignedLead')}</span>
      {assigned.map((cat) => {
        const name = categoryLabel(t, cat);
        const remove = t('templates.unassign', { name });
        return (
          <span key={cat.id} className="prop-value-btn entry-head-field head-box" title={`${cat.emoji} ${name}`}>
            <span className="min-w-0 truncate">{cat.emoji} {name}</span>
            <button type="button" className="head-box-remove" title={remove} aria-label={remove} onClick={() => toggle(cat)}>
              <X size={12} />
            </button>
          </span>
        );
      })}
      {free.length > 0 && (
        <Dropdown
          value=""
          align="left"
          portal
          options={free.map((cat) => ({ value: cat.id, label: categoryLabel(t, cat), emoji: cat.emoji, hint: otherOf(cat) }))}
          onChange={(id) => { const cat = free.find((c) => c.id === id); if (cat) toggle(cat); }}
          trigger={({ open, toggle: openMenu }) => (
            <HeadAddPill label={t('templates.addCategory')} haspopup="listbox" expanded={open} onClick={openMenu} />
          )}
        />
      )}
    </>
  );
}

/** In a template's properties window: the categories it is assigned to, only shown. */
export function TemplateCategoriesSection(props: Assignment) {
  const { t } = useTranslation();
  const { assigned } = useAssignment(props);
  return (
    <SidebarSection storageKey="template-sidebar-categories-open" label={t('templates.assigned')} count={assigned.length}>
      {assigned.length === 0 && <SidebarEmpty>{t('templates.assignedNone')}</SidebarEmpty>}
      {assigned.map((cat) => (
        <div key={cat.id} className="flex items-center gap-1.5 pl-[9px] pr-3 py-1.5 text-[13px] min-w-0">
          <RowIcon>{cat.emoji}</RowIcon>
          <span className="sidebar-prop-value truncate">{categoryLabel(t, cat)}</span>
        </div>
      ))}
    </SidebarSection>
  );
}
