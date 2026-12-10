import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue, 
  useComboboxAnchor
} from "@/components/ui/combobox"
import { useState } from 'react'


export function ComboBox({options, selected, setSelected, placeholder = ""}) {
  const anchor = useComboboxAnchor();

  return (
    <>
    <Combobox items={options} 
      itemToStringLabel={(item) => item.name} highlightItemOnHover={true} onValueChange={setSelected} value={selected}>
      <ComboboxInput ref={anchor} className="border border-solid bg-white" placeholder={placeholder}
      />
      
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>No items found.</ComboboxEmpty>
        <ComboboxList>
          {(item) => (
            <ComboboxItem key={item.id} value={item}>
              {item.name}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
    </>
  )
}
