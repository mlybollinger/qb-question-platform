import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxValue, 
  useComboboxAnchor
} from "@/components/ui/combobox"
import { useState } from 'react'


/** A searchable picker. `groups` is [{ value: heading, items: [{ id, name }] }]. */
export function ComboBox({groups, selected, setSelected, placeholder = ""}) {
  const anchor = useComboboxAnchor();

  return (
    <>
    <Combobox items={groups} 
      itemToStringLabel={(item) => item.name} highlightItemOnHover={true} onValueChange={setSelected} value={selected}>
      <ComboboxInput ref={anchor} className="border border-solid bg-white" placeholder={placeholder}
      />
      
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>No items found.</ComboboxEmpty>
        <ComboboxList>
          {(group) => (
            <ComboboxGroup key={group.id} items={group.items}>
              <ComboboxLabel className="text-sm font-bold text-ink">{group.value}</ComboboxLabel>
              <ComboboxCollection>
                {(item) => (
                  <ComboboxItem key={item.id} value={item} className="pl-5">
                    {item.name}
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
    </>
  )
}
