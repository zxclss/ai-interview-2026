/**
 * Shared Core Parser & Math/Mermaid Renderer for 2026 AI Interview Handbook Templates
 * Provides pre-rendered KaTeX, GFM Tables, Alerts, and structured 20-question JSON via window.InterviewEngine
 */
(function () {
  function loadCss(primary, backup) {
    if (document.querySelector('link[data-katex-css]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.setAttribute('data-katex-css', '1');
    link.href = primary;
    link.onerror = function () {
      link.onerror = null;
      link.href = backup;
    };
    document.head.appendChild(link);
  }

  function loadScript(primary, backup) {
    return new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = primary;
      s.onload = () => resolve(true);
      s.onerror = () => {
        const b = document.createElement('script');
        b.src = backup;
        b.onload = () => resolve(true);
        b.onerror = () => resolve(false);
        document.head.appendChild(b);
      };
      document.head.appendChild(s);
    });
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function renderInline(title) {
    let s = escapeHtml(title);
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\$([^\$]+)\$/g, (_, tex) => {
      if (window.katex) {
        try {
          return window.katex.renderToString(tex, { displayMode: false, throwOnError: false, strict: false });
        } catch (e) {}
      }
      return tex;
    });
    return s;
  }

  function renderMarkdownSafe(md) {
    if (!md || !md.trim()) return '';
    const codeBlocks = [];
    const inlineCodes = [];
    const displayMaths = [];
    const inlineMaths = [];

    let text = md.replace(/\r\n/g, '\n');

    text = text.replace(/```([\w-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const id = codeBlocks.length;
      codeBlocks.push({ lang: (lang || '').trim().toLowerCase(), code });
      return `\n\n@@CODEBLOCK${id}@@\n\n`;
    });

    text = text.replace(/`([^`\n]+)`/g, (_, code) => {
      const id = inlineCodes.length;
      inlineCodes.push(code);
      return `@@INLINECODE${id}@@`;
    });

    text = text.replace(/\\\$/g, '@@ESCAPEDDOLLAR@@');

    text = text.replace(/\$\$([\s\S]*?)\$\$/g, (_, formula) => {
      const id = displayMaths.length;
      displayMaths.push(formula.trim());
      return `\n\n@@DISPLAYMATH${id}@@\n\n`;
    });

    text = text.replace(/\$([^\$\n]+?)\$/g, (_, formula) => {
      const id = inlineMaths.length;
      inlineMaths.push(formula.trim());
      return `@@INLINEMATH${id}@@`;
    });

    text = text.replace(
      /^>[ \t]*\[!(IMPORTANT|TIP|NOTE|WARNING|CAUTION)\][ \t]*(.*)\n((?:^>.*\n?)*)/gm,
      (_, type, firstLine, restLines) => {
        const kind = type.toLowerCase();
        const labels = {
          important: '核心要点',
          tip: '备考锦囊',
          note: '补充说明',
          warning: '注意事项',
          caution: '高危警示'
        };
        const bodyMd = ((firstLine ? firstLine + '\n' : '') + restLines.replace(/^>[ \t]?/gm, '')).trim();
        const innerHtml = window.marked ? window.marked.parse(bodyMd) : bodyMd;
        return `\n\n<div class="iv-alert iv-alert-${kind}"><div class="iv-alert-title">${labels[kind] || type}</div>${innerHtml}</div>\n\n`;
      }
    );

    let html = window.marked
      ? window.marked.parse(text, { gfm: true, breaks: false })
      : '<pre>' + escapeHtml(text) + '</pre>';

    html = html.replace(/<table>/g, '<div class="iv-table-wrap"><table>').replace(/<\/table>/g, '</table></div>');

    html = html.replace(/(?:<p>)?@@DISPLAYMATH(\d+)@@(?:<\/p>)?/g, (_, idx) => {
      const tex = displayMaths[Number(idx)];
      if (window.katex) {
        try {
          return window.katex.renderToString(tex, { displayMode: true, throwOnError: false, strict: false });
        } catch (e) {}
      }
      return `<pre>$$${escapeHtml(tex)}$$</pre>`;
    });

    html = html.replace(/@@INLINEMATH(\d+)@@/g, (_, idx) => {
      const tex = inlineMaths[Number(idx)];
      if (window.katex) {
        try {
          return window.katex.renderToString(tex, { displayMode: false, throwOnError: false, strict: false });
        } catch (e) {}
      }
      return `<code>$${escapeHtml(tex)}$</code>`;
    });

    html = html.replace(/@@INLINECODE(\d+)@@/g, (_, idx) => {
      return `<code>${escapeHtml(inlineCodes[Number(idx)])}</code>`;
    });

    html = html.replace(/(?:<p>)?@@CODEBLOCK(\d+)@@(?:<\/p>)?/g, (_, idx) => {
      const block = codeBlocks[Number(idx)];
      if (block.lang === 'mermaid') {
        const encoded = encodeURIComponent(block.code);
        return `<div class="iv-mermaid-wrap"><div class="mermaid" data-src="${encoded}">${escapeHtml(block.code)}</div></div>`;
      }
      return `<pre><code class="lang-${escapeHtml(block.lang)}">${escapeHtml(block.code)}</code></pre>`;
    });

    html = html.replace(/@@ESCAPEDDOLLAR@@/g, '$');
    return html;
  }

  function parseAll(rawMd) {
    const md = (rawMd || '').replace(/\r\n/g, '\n');
    const firstModIdx = md.indexOf('## 模块一');
    let introMd = firstModIdx > -1 ? md.slice(0, firstModIdx) : '';
    introMd = introMd.replace(/^#\s+.*\n+/, '').replace(/\n---\s*$/, '').trim();

    let bodyMd = firstModIdx > -1 ? md.slice(firstModIdx) : md;
    let outroMd = '';
    const outroIdx = bodyMd.indexOf('## 附：');
    if (outroIdx > -1) {
      outroMd = bodyMd.slice(outroIdx).trim();
      bodyMd = bodyMd.slice(0, outroIdx).trim();
    }

    const modules = [];
    const allQuestions = [];
    const modRegex = /^##\s+(模块[一二三四][^\n]*)/gm;
    const modMatches = [...bodyMd.matchAll(modRegex)];

    modMatches.forEach((m, i) => {
      const modTitle = m[1].trim();
      const modId = 'm' + (i + 1);
      const modShort = modTitle.split('：')[0];
      const modDesc = (modTitle.split('：')[1] || modTitle).replace(/（Q\d+\s*~\s*Q\d+）/, '').trim();
      const start = m.index + m[0].length;
      const end = i + 1 < modMatches.length ? modMatches[i + 1].index : bodyMd.length;
      const modContent = bodyMd.slice(start, end);

      const qRegex = /^###\s+第\s*(\d+)\s*题[：:]\s*([^\n]+)/gm;
      const qMatches = [...modContent.matchAll(qRegex)];
      const questions = [];

      qMatches.forEach((qm, qi) => {
        const qNum = Number(qm[1]);
        const rawTitle = qm[2].trim();
        const tagMatch = rawTitle.match(/^【([^】]+)】\s*(.*)$/);
        const tag = tagMatch ? tagMatch[1] : modShort;
        const cleanTitle = tagMatch ? tagMatch[2] : rawTitle;

        const qStart = qm.index + qm[0].length;
        const qEnd = qi + 1 < qMatches.length ? qMatches[qi + 1].index : modContent.length;
        const qRaw = modContent.slice(qStart, qEnd).replace(/\n---\s*$/, '').trim();

        const ansMarker = qRaw.indexOf('#### 💡');
        const fuMarker = qRaw.indexOf('#### 🔥');

        let promptMd = '';
        let answerMd = '';
        const followups = [];

        if (ansMarker > -1) {
          promptMd = qRaw.slice(0, ansMarker).replace(/^####\s*🎯[^\n]*\n+/, '').trim();
          const ansEnd = fuMarker > -1 ? fuMarker : qRaw.length;
          answerMd = qRaw.slice(ansMarker, ansEnd).replace(/^####\s*💡[^\n]*\n+/, '').replace(/\n---\s*$/, '').trim();
        } else {
          answerMd = qRaw;
        }

        if (fuMarker > -1) {
          const fuBlock = qRaw.slice(fuMarker).replace(/^####\s*🔥[^\n]*\n+/, '').trim();
          const subRegex = /^#####\s+([^\n]+)/gm;
          const subMatches = [...fuBlock.matchAll(subRegex)];
          subMatches.forEach((sm, si) => {
            const fuTitle = sm[1].trim();
            const sStart = sm.index + sm[0].length;
            const sEnd = si + 1 < subMatches.length ? subMatches[si + 1].index : fuBlock.length;
            const fuBody = fuBlock.slice(sStart, sEnd).replace(/\n---\s*$/, '').trim();
            followups.push({
              index: si + 1,
              title: fuTitle,
              titleHtml: renderInline(fuTitle),
              bodyHtml: renderMarkdownSafe(fuBody)
            });
          });
        }

        const qObj = {
          num: qNum,
          numPad: String(qNum).padStart(2, '0'),
          id: 'q-' + qNum,
          modId,
          modShort,
          modDesc,
          modTitle,
          tag,
          rawTitle,
          cleanTitle,
          titleHtml: renderInline(cleanTitle),
          promptPlain: promptMd.replace(/^>\s*/gm, '').replace(/[*`"]/g, '').trim(),
          promptHtml: renderMarkdownSafe(promptMd),
          answerHtml: renderMarkdownSafe(answerMd),
          followups,
          searchText: `${qNum} ${rawTitle} ${promptMd} ${answerMd} ${followups.map((f) => f.title + ' ' + f.bodyHtml).join(' ')}`.toLowerCase()
        };

        questions.push(qObj);
        allQuestions.push(qObj);
      });

      modules.push({ id: modId, shortName: modShort, desc: modDesc, title: modTitle, questions });
    });

    return {
      introHtml: renderMarkdownSafe(introMd),
      outroHtml: renderMarkdownSafe(outroMd),
      modules,
      questions: allQuestions
    };
  }

  let cachedData = null;

  window.InterviewEngine = {
    async init() {
      loadCss(
        'https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.css',
        'https://unpkg.com/katex@0.16.9/dist/katex.min.css'
      );
      await Promise.all([
        window.marked
          ? Promise.resolve(true)
          : loadScript(
              'https://cdnjs.cloudflare.com/ajax/libs/marked/12.0.2/marked.min.js',
              'https://unpkg.com/marked@12.0.2/marked.min.js'
            ),
        window.katex
          ? Promise.resolve(true)
          : loadScript(
              'https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.js',
              'https://unpkg.com/katex@0.16.9/dist/katex.min.js'
            ),
        window.mermaid
          ? Promise.resolve(true)
          : loadScript(
              'https://cdnjs.cloudflare.com/ajax/libs/mermaid/10.9.1/mermaid.min.js',
              'https://unpkg.com/mermaid@10.9.1/dist/mermaid.min.js'
            )
      ]);
      if (!cachedData) {
        cachedData = parseAll(window.INTERVIEW_MD || '');
      }
      return cachedData;
    },

    async renderMermaid(theme) {
      if (!window.mermaid) return;
      document.querySelectorAll('.mermaid[data-src]').forEach((el) => {
        el.removeAttribute('data-processed');
        el.textContent = decodeURIComponent(el.getAttribute('data-src'));
      });
      window.mermaid.initialize({
        startOnLoad: false,
        theme: theme || 'default',
        securityLevel: 'loose'
      });
      try {
        await window.mermaid.run({ querySelector: '.mermaid' });
      } catch (e) {
        console.warn('Mermaid warning:', e);
      }
    },

    getMastered() {
      try {
        return JSON.parse(localStorage.getItem('ai_iv_mastered') || '{}');
      } catch (e) {
        return {};
      }
    },

    toggleMastered(num) {
      const m = this.getMastered();
      if (m[num]) delete m[num];
      else m[num] = true;
      localStorage.setItem('ai_iv_mastered', JSON.stringify(m));
      return !!m[num];
    }
  };
})();
