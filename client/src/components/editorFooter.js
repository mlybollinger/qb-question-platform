import { useMemo, useState } from 'react';
import { useQuestion } from '../context/questionContext';
import { Button } from '@/components/ui/button';
import { ComboBox } from './select/Combobox';
import { SelectComponent } from './select/Select';
import { groupCategories } from '../lib/categories';

const STATUSES = ['written', 'edited', 'proofread'];

export function EditorFooter() {
  const {
    value,
    categories,
    selectedCategory,
    setSelectedCategory,
    status,
    setStatus,
    onSubmit,
    hasExistingQuestion,
    canEdit = true,
    canChangeStatus,
  } = useQuestion();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const categoryGroups = useMemo(() => groupCategories(categories), [categories]);
  const needsCategory = Boolean(value.trim()) && !selectedCategory;
  const canSubmit = Boolean(value.trim()) && Boolean(selectedCategory);
  const idleLabel = hasExistingQuestion ? 'Save' : 'Submit';

  const submit = async () => {
    setIsSubmitting(true);
    try {
      await onSubmit(value, selectedCategory?.id);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!canEdit) return null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2">
            <span>Category</span>
            <ComboBox
              groups={categoryGroups}
              selected={selectedCategory}
              setSelected={setSelectedCategory}
              placeholder="Choose a category"
            />
          </label>
          {hasExistingQuestion && canChangeStatus && (
            <div className="flex items-center gap-2">
              <span>Status</span>
              <SelectComponent options={STATUSES} value={status} setValue={setStatus} />
            </div>
          )}
        </div>
        <div className="flex items-center gap-3">
          {needsCategory && <span className="text-sm text-muted-foreground">Choose a category to {idleLabel.toLowerCase()}</span>}
          <Button size="lg" className="min-w-32 px-4" onClick={submit} disabled={!canSubmit || isSubmitting}>
            {isSubmitting ? `${hasExistingQuestion ? 'Saving' : 'Submitting'}…` : idleLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default EditorFooter;
