import React from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';

export default function RichTextEditor({ content, onChange, placeholder = 'Write your thoughts…' }) {
  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Link.configure({ openOnClick: false }),
      Placeholder.configure({ placeholder }),
    ],
    content,
    onUpdate: ({ editor }) => {
      if (onChange) onChange(editor.getHTML());
    },
  });

  if (!editor) return null;

  const toggle = (fn) => (e) => { e.preventDefault(); fn(); };

  return (
    <div className="tiptap-wrap">
      <div className="tiptap-toolbar">
        <button
          type="button"
          className={editor.isActive('bold') ? 'active' : ''}
          onMouseDown={toggle(() => editor.chain().focus().toggleBold().run())}
          title="Bold"
        ><b>B</b></button>
        <button
          type="button"
          className={editor.isActive('italic') ? 'active' : ''}
          onMouseDown={toggle(() => editor.chain().focus().toggleItalic().run())}
          title="Italic"
        ><i>I</i></button>
        <button
          type="button"
          className={editor.isActive('underline') ? 'active' : ''}
          onMouseDown={toggle(() => editor.chain().focus().toggleUnderline().run())}
          title="Underline"
        ><u>U</u></button>
        <button
          type="button"
          className={editor.isActive('heading', { level: 2 }) ? 'active' : ''}
          onMouseDown={toggle(() => editor.chain().focus().toggleHeading({ level: 2 }).run())}
          title="Heading"
        >H</button>
        <button
          type="button"
          className={editor.isActive('bulletList') ? 'active' : ''}
          onMouseDown={toggle(() => editor.chain().focus().toggleBulletList().run())}
          title="List"
        >≡</button>
      </div>
      <EditorContent editor={editor} className="tiptap-editor" />
    </div>
  );
}
