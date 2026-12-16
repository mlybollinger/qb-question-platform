import React, { useRef, useMemo } from 'react';
import {
  MDXEditor,
  toolbarPlugin,
  BoldItalicUnderlineToggles,
  markdownShortcutPlugin,
  UndoRedo,
  Separator,
  jsxPlugin,
} from '@mdxeditor/editor';
import '@mdxeditor/editor/style.css';
import './slateEditor.css';
import { useQuestion } from '../context/questionContext';
import { SpecialCharacterPicker } from './specialCharacters';

const PronunciationGuideDescriptor = {
  name: 'PronunciationGuide',
  kind: 'text',
  props: [
    { name: 'word', type: 'string' },
    { name: 'pg', type: 'string' },
  ],
  hasChildren: false,
  Editor: ({ mdastNode }) => {
    const attrs = mdastNode.attributes ?? [];
    const pg = attrs.find((a) => a.name === 'pg')?.value ?? '';
    const word = attrs.find((a) => a.name === 'word')?.value ?? '';
    return (
      <span contentEditable={false}>
        {word}
        <span className="pronunciation-guide">("{pg}")</span>
      </span>
    );
  },
};

export function MdxEditor() {
  const { value, setValue, canEdit = true, revision = 0, onNormalize } = useQuestion();
  const editorRef = useRef(null);

  const plugins = useMemo(
    () => [
      // No toolbar when read-only: its buttons could still change the text.
      canEdit && toolbarPlugin({
        toolbarContents: () => (
          <>
            <UndoRedo />
            <Separator />
            <BoldItalicUnderlineToggles />
            <Separator />
            <button
              className="mdxeditor-toolbar-button pg-button"
              title="Add Pronunciation Guide"
              onMouseDown={(e) => {
                e.preventDefault();
                const selectedText = window.getSelection()?.toString() || '';
                const word = selectedText || window.prompt('Enter the word:');
                if (!word) return;
                const pg = window.prompt('Enter the pronunciation guide:');
                if (!pg) return;
                editorRef.current?.insertMarkdown(
                  `<PronunciationGuide word="${word}" pg="${pg}" />`
                );
              }}
            >
              PG
            </button>
            <SpecialCharacterPicker />
          </>
        ),
      }),
      jsxPlugin({ jsxComponentDescriptors: [PronunciationGuideDescriptor] }),
      markdownShortcutPlugin(),
    ].filter(Boolean),
    [canEdit]
  );

  return (
    <div className="flex flex-col max-w-[800px]">
      <MDXEditor
        // Plugins are read once, so remount if editing rights change.
        // A new revision replaces the text, which the editor only reads on mount.
        key={`${canEdit}-${revision}`}
        readOnly={!canEdit}
        ref={editorRef}
        markdown={value}
        // The editor may reformat text as it loads; that isn't an unsaved change.
        onChange={(markdown, isLoadFormatting) => {
          setValue(markdown);
          if (isLoadFormatting) onNormalize?.(markdown);
        }}
        placeholder=""
        className="mdx-question-editor min-h-[200px]"
        plugins={plugins}
      />
    </div>
  );
}

export default MdxEditor;
