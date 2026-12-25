/**
 * A set's subcategories under their main categories: [{ value: "History", items: [category] }].
 * Main categories are headings only, since questions belong in a subcategory.
 */
export const groupCategories = (categories) => {
  const groups = new Map();
  for (const category of categories) {
    if (!category?.parent) continue;
    const { id, name } = category.parent;
    if (!groups.has(id)) groups.set(id, { id, value: name, items: [] });
    groups.get(id).items.push(category);
  }
  return [...groups.values()];
};
