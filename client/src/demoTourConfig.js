/**
 * Chapel Demo Tour — Product Walkthrough
 *
 * This tour tells the story of Chapel through its features.
 * Designed to be screen-recorded as a product explainer.
 *
 * Narrative arc:
 *   1. Welcome — what is Chapel?
 *   2. Seeding — how easy it is to fill it with YOUR stuff
 *   3. The Library — browse what you've built
 *   4. The Constellation — see unexpected connections
 *   5. Visualize — ask a question, get an answer from your own canon
 *   6. Connect — put works in conversation
 *   7. Living Essay — write with your library woven in
 *   8. Finale — the second brain that surfaces your own ideas back to you
 */

export const TOUR_STEPS = [

  // ═══════════════════════════════════════════════════════════════════════
  // ACT 1: WELCOME
  // ═══════════════════════════════════════════════════════════════════════

  {
    id: 'welcome',
    action: 'highlight',
    target: '.home-title',
    tooltip: 'Chapel is a sanctuary for the books, art, poems, articles, quotes, and ideas that moved you — a second brain built from things you love.',
    duration: 6000,
  },
  {
    id: 'welcome-2',
    action: 'highlight',
    target: '.home-subtitle',
    tooltip: 'Everything you add becomes part of a living constellation. The more you add, the more Chapel reveals — connections you didn\'t know were there.',
    duration: 5500,
  },

  // ═══════════════════════════════════════════════════════════════════════
  // ACT 2: SEEDING YOUR CHAPEL (how easy it is to add things)
  // ═══════════════════════════════════════════════════════════════════════

  {
    id: 'enter-chapel',
    action: 'click',
    target: '.home-actions .btn-primary',
    tooltip: 'Let\'s start by seeing how easy it is to fill your Chapel.',
    duration: 2500,
  },
  {
    id: 'seed-wait',
    action: 'wait',
    target: null,
    tooltip: '',
    duration: 1500,
    delay: 0,
  },
  {
    id: 'seed-overview',
    action: 'highlight',
    target: '.page-header',
    tooltip: 'There are many ways to get your favourite things into Chapel — one at a time, in bulk, or by connecting your existing accounts.',
    duration: 5000,
  },
  {
    id: 'seed-add-one',
    action: 'highlight',
    target: '.btn-primary',
    tooltip: 'Add a single work — search by title and Chapel fills in the cover, author, year, and genres automatically. Works for books, poems, songs, movies, and TV shows.',
    duration: 5500,
  },
  {
    id: 'seed-bulk',
    action: 'highlight',
    target: '.page-header .btn-ghost:nth-last-child(2)',
    tooltip: '"Light many" — paste a list of titles, upload a CSV of all your books with reviews, or a spreadsheet of quotes. For artworks: drag & drop photos from your phone or Finder.',
    duration: 6000,
  },
  {
    id: 'seed-article',
    action: 'highlight',
    target: '.page-header a[href="/article"]',
    tooltip: 'Paste any article URL — Chapel extracts the title, author, key ideas, and memorable quotes. Works with Google Docs too. PDFs can be uploaded directly.',
    duration: 5500,
  },
  {
    id: 'seed-import',
    action: 'highlight',
    target: '.page-header a[href="/import"]',
    tooltip: 'Connect your Substack, Medium, or Are.na — Chapel imports all your posts and blocks in one go, with full idea extraction. Your writing becomes part of your constellation.',
    duration: 6000,
  },
  {
    id: 'seed-fetch',
    action: 'highlight',
    target: '.nodes-grid',
    tooltip: 'After importing, "Fetch all details" runs through your library one by one — filling in covers, metadata, and AI-generated tags. You can stop and resume anytime.',
    duration: 5500,
  },

  // ═══════════════════════════════════════════════════════════════════════
  // ACT 3: THE LIBRARY (browsing what you've built)
  // ═══════════════════════════════════════════════════════════════════════

  {
    id: 'library-grid',
    action: 'highlight',
    target: '.nodes-grid',
    tooltip: 'Your library. Every work you\'ve added lives here — hover any card to see its title and creator.',
    duration: 4500,
  },
  {
    id: 'library-filters',
    action: 'click',
    target: '.type-filter-btn:nth-child(3)',
    tooltip: 'Filter by type. Books, artworks, poems, articles, songs, movies, TV shows, and quotes — each with its own colour in the constellation.',
    duration: 4000,
  },
  {
    id: 'library-card',
    action: 'click',
    target: '.node-card:first-child',
    tooltip: 'Click any work to see your notes, extracted ideas, tags, and connections to other works.',
    duration: 3000,
  },
  {
    id: 'detail-wait',
    action: 'wait',
    target: null,
    tooltip: '',
    duration: 2000,
    delay: 0,
  },
  {
    id: 'detail-page',
    action: 'highlight',
    target: '.node-detail',
    tooltip: 'The detail page — your thoughts, AI-extracted ideas, tags you can edit, quotes pulled from the text, and all the related works that share themes with this one.',
    duration: 6000,
  },

  // ═══════════════════════════════════════════════════════════════════════
  // ACT 4: THE CONSTELLATION (seeing unexpected connections)
  // ═══════════════════════════════════════════════════════════════════════

  {
    id: 'go-constellation',
    action: 'click',
    target: '.nav-links a[href="/map"]',
    tooltip: 'Now for the magic — the Constellation.',
    duration: 2500,
  },
  {
    id: 'constellation-wait',
    action: 'wait',
    target: null,
    tooltip: '',
    duration: 3500,
    delay: 0,
  },
  {
    id: 'constellation-main',
    action: 'highlight',
    target: '.map-canvas-area',
    tooltip: 'Every work is a star. Works that share tags, ideas, or themes are connected by lines — forming clusters you never planned. A poem connected to a painting connected to an article you read years ago.',
    duration: 7000,
  },
  {
    id: 'constellation-node',
    action: 'exec',
    target: '.map-canvas-area',
    tooltip: 'Click any node to preview it. Drag nodes to pull apart clusters and explore. Double-click to release.',
    duration: 5000,
    exec: () => {
      const canvas = document.querySelector('.map-canvas-area canvas');
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        canvas.dispatchEvent(new MouseEvent('click', {
          bubbles: true,
          clientX: rect.left + rect.width * 0.42,
          clientY: rect.top + rect.height * 0.42,
        }));
      }
    },
  },
  {
    id: 'constellation-sidebar',
    action: 'highlight',
    target: '.map-sidebar',
    tooltip: 'Filter by type, year, or keyword. Click any keyword to light up matching nodes. Hide noisy connections. Export your keyword list for analysis.',
    duration: 5000,
  },

  // ═══════════════════════════════════════════════════════════════════════
  // ACT 5: VISUALIZE (asking questions of your own canon)
  // ═══════════════════════════════════════════════════════════════════════

  {
    id: 'go-visualize',
    action: 'click',
    target: '.nav-links a[href="/visualize"]',
    tooltip: 'Visualize — ask a question, and Chapel surfaces the answer from your own library.',
    duration: 3000,
  },
  {
    id: 'viz-wait',
    action: 'wait',
    target: null,
    tooltip: '',
    duration: 1500,
    delay: 0,
  },
  {
    id: 'viz-explain',
    action: 'highlight',
    target: '.viz-prompt-bar',
    tooltip: 'Enter any theme, question, or quote. Claude reads your entire library and selects the works that speak to it — with reasons for each choice.',
    duration: 7500,
  },
  {
    id: 'viz-type',
    action: 'type',
    target: '.viz-prompt-input',
    tooltip: '',
    typeText: 'sight unseen',
    duration: 4000,
  },
  {
    id: 'viz-load-saved',
    action: 'exec',
    target: '.viz-prompt-bar',
    tooltip: 'Each visualization can be saved and revisited. Here\'s one we prepared earlier…',
    duration: 2500,
    exec: () => {
      const btn = document.querySelector('.viz-library-toggle');
      if (btn) btn.click();
    },
  },
  {
    id: 'viz-click-saved',
    action: 'exec',
    target: '.viz-library-panel',
    tooltip: '',
    duration: 2000,
    delay: 800,
    exec: () => {
      const items = document.querySelectorAll('.viz-library-item-btn');
      for (const item of items) {
        if (item.textContent.toLowerCase().includes('eye behind the eye')) {
          item.click();
          return;
        }
      }
      // Fallback — match on any "eye"
      for (const item of items) {
        if (item.textContent.toLowerCase().includes('eye')) {
          item.click();
          return;
        }
      }
    },
  },
  {
    id: 'viz-result-wait',
    action: 'wait',
    target: null,
    tooltip: '',
    duration: 2500,
    delay: 0,
  },
  {
    id: 'viz-result',
    action: 'highlight',
    target: '.viz-canvas-wrap',
    tooltip: 'A curated constellation — books, artworks, articles, and quotes that all speak to "The Eye Behind the Eye," drawn from your own collection. Your canon, answering your question.',
    duration: 7000,
  },

  // ═══════════════════════════════════════════════════════════════════════
  // ACT 6: CONNECT (intentional juxtaposition)
  // ═══════════════════════════════════════════════════════════════════════

  {
    id: 'go-connect',
    action: 'click',
    target: '.nav-links a[href="/connect"]',
    tooltip: 'Connect — put specific works in intentional conversation.',
    duration: 3000,
  },
  {
    id: 'connect-wait',
    action: 'wait',
    target: null,
    tooltip: '',
    duration: 1500,
    delay: 0,
  },
  {
    id: 'connect-explain',
    action: 'highlight',
    target: '.connect-topic-input',
    tooltip: 'Pick a uniting question. Add the specific works you want to think with. Write what each one contributes. Then generate a visual essay of how they speak to each other.',
    duration: 6000,
  },
  {
    id: 'connect-type-topic',
    action: 'type',
    target: '.connect-topic-input',
    tooltip: '',
    typeText: 'The body as a site of power',
    duration: 4500,
  },
  {
    id: 'connect-search',
    action: 'type',
    target: '.connect-picker .form-input',
    tooltip: 'Search your library to bring works into the conversation.',
    typeText: 'Iliad',
    duration: 3000,
  },
  {
    id: 'connect-select',
    action: 'click',
    target: '.connect-search-results .connect-search-result:first-child',
    tooltip: '',
    duration: 2500,
    delay: 800,
  },
  {
    id: 'connect-angle',
    action: 'type',
    target: '.connect-angle-textarea',
    tooltip: 'Write your angle — what does this work say about the topic? Claude can suggest quotes and tags to support it.',
    typeText: 'Simone Weil reads the Iliad as a poem about force — how it deforms everyone it touches.',
    duration: 6000,
    delay: 500,
  },

  // ═══════════════════════════════════════════════════════════════════════
  // ACT 7: LIVING ESSAY (writing with your library woven in)
  // ═══════════════════════════════════════════════════════════════════════

  {
    id: 'go-essay',
    action: 'click',
    target: '.nav-links a[href="/essay"]',
    tooltip: 'Living Essay — write essays with your library woven directly into the text.',
    duration: 3000,
  },
  {
    id: 'essay-wait',
    action: 'wait',
    target: null,
    tooltip: '',
    duration: 1500,
    delay: 0,
  },
  {
    id: 'essay-title',
    action: 'type',
    target: '.essay-title-input',
    tooltip: '',
    typeText: 'On Force and Tenderness',
    duration: 3500,
  },
  {
    id: 'essay-body-1',
    action: 'type',
    target: '.essay-editor .tiptap',
    tooltip: 'Type @ to tag any work from your library…',
    typeText: 'In the ',
    duration: 1500,
    delay: 400,
  },
  {
    id: 'essay-mention-1',
    action: 'exec',
    target: '.essay-editor .tiptap',
    tooltip: 'It becomes a rich, clickable reference — golden text that readers can explore.',
    duration: 4500,
    exec: async () => {
      const editor = document.querySelector('.essay-editor .tiptap');
      if (!editor) return;
      editor.focus();
      for (const ch of '@Iliad') {
        document.execCommand('insertText', false, ch);
        await new Promise(r => setTimeout(r, 70 + Math.random() * 50));
      }
      await new Promise(r => setTimeout(r, 800));
      const s = document.querySelector('.essay-suggestion-list .essay-suggestion-item');
      if (s) s.click();
    },
  },
  {
    id: 'essay-body-2',
    action: 'type',
    target: '.essay-editor .tiptap',
    tooltip: '',
    typeText: ' we see how force renders a body subject. Think of the body as depicted in ',
    duration: 4500,
    delay: 400,
  },
  {
    id: 'essay-mention-2',
    action: 'exec',
    target: '.essay-editor .tiptap',
    tooltip: '',
    duration: 4000,
    exec: async () => {
      const editor = document.querySelector('.essay-editor .tiptap');
      if (!editor) return;
      editor.focus();
      // Type without spaces — TipTap's mention popup closes on space
      for (const ch of '@Giovanni') {
        document.execCommand('insertText', false, ch);
        await new Promise(r => setTimeout(r, 70 + Math.random() * 50));
      }
      await new Promise(r => setTimeout(r, 900));
      // Prefer a suggestion whose text mentions Giovanni's Room
      const items = document.querySelectorAll('.essay-suggestion-list .essay-suggestion-item');
      let picked = null;
      for (const item of items) {
        if (item.textContent.toLowerCase().includes("giovanni")) { picked = item; break; }
      }
      if (!picked && items.length) picked = items[0];
      if (picked) picked.click();
    },
  },
  {
    id: 'essay-body-3',
    action: 'type',
    target: '.essay-editor .tiptap',
    tooltip: '',
    typeText: ' — the site of tenderness and force, where vulnerability is the precondition for being fully alive.',
    duration: 4500,
    delay: 300,
  },
  {
    id: 'essay-sidebar',
    action: 'highlight',
    target: '.essay-sidebar',
    tooltip: 'The sidebar tracks every work and idea you\'ve tagged. Click any to preview. Publish to share a beautiful read-only page — anyone with the link can explore the works you reference.',
    duration: 6000,
  },
  {
    id: 'essay-save',
    action: 'exec',
    target: '.essay-main',
    tooltip: 'Save and publish…',
    duration: 2500,
    exec: () => {
      const btns = document.querySelectorAll('.essay-main .btn-primary');
      if (btns.length) btns[0].click();
    },
  },
  {
    id: 'essay-save-wait',
    action: 'wait',
    target: null,
    tooltip: '',
    duration: 2500,
    delay: 0,
  },
  {
    id: 'essay-publish',
    action: 'exec',
    target: '.essay-main',
    tooltip: '',
    duration: 2000,
    exec: () => {
      const btns = document.querySelectorAll('.essay-main .btn-ghost');
      for (const btn of btns) {
        if (btn.textContent.includes('Publish')) { btn.click(); break; }
      }
    },
  },
  {
    id: 'essay-publish-wait',
    action: 'wait',
    target: null,
    tooltip: '',
    duration: 2500,
    delay: 0,
  },
  {
    id: 'essay-view',
    action: 'exec',
    target: '.essay-main',
    tooltip: 'View the published essay — a shareable page where readers can click the golden references to explore each work.',
    duration: 3500,
    exec: () => {
      const links = document.querySelectorAll('.essay-main a.btn-ghost');
      for (const link of links) {
        if (link.textContent.includes('View Living Essay')) {
          window.location.href = link.href;
          break;
        }
      }
    },
  },
  {
    id: 'read-wait',
    action: 'wait',
    target: null,
    tooltip: '',
    duration: 3000,
    delay: 0,
  },
  {
    id: 'read-result',
    action: 'highlight',
    target: 'body',
    tooltip: 'The published essay — tagged works appear as golden text with full details in the sidebar. Anyone with the link can read it and explore your references.',
    duration: 6000,
  },

  // ═══════════════════════════════════════════════════════════════════════
  // ACT 8: FINALE
  // ═══════════════════════════════════════════════════════════════════════

  {
    id: 'go-home',
    action: 'exec',
    target: null,
    tooltip: '',
    duration: 1500,
    delay: 0,
    exec: () => {
      // Only navigate if not already home — otherwise we'd reload and re-run this step
      if (window.location.pathname !== '/') {
        window.location.href = '/';
      }
    },
  },
  {
    id: 'finale-wait',
    action: 'wait',
    target: null,
    tooltip: '',
    duration: 1500,
    delay: 0,
  },
  {
    id: 'finale',
    action: 'highlight',
    target: '.home-hero',
    tooltip: 'Chapel. A monument to what matters to you. Add the books you\'ve read, the art that stopped you, the quotes you carry. Watch them form a constellation — then ask it questions, put works in conversation, and write essays that weave your library into every sentence. Your canon, illuminated.',
    duration: 9000,
  },
];
