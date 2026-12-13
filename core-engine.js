/**
 * Shared Core Parser, Math/Mermaid Renderer & Global 5-Template Switcher
 * Powers all 5 MiniMax-M4 frontend templates seamlessly.
 */
(function () {
  const TEMPLATES = [
    {
      id: '1',
      file: './',
      matchFiles: ['', 'index.html', 'template-1.html'],
      name: '极夜星环',
      sub: 'Linear / Raycast 暗黑流光风',
      colors: ['#06070B', '#6366F1', '#A855F7']
    },
    {
      id: '2',
      file: 'template-2.html',
      matchFiles: ['template-2.html'],
      name: '纸墨书院',
      sub: 'Readwise 暖调杂志精读风',
      colors: ['#F7F4EC', '#C2410C', '#15803D']
    },
    {
      id: '3',
      file: 'template-3.html',
      matchFiles: ['template-3.html'],
      name: '冲刺牌组',
      sub: 'Anki 抽认卡闯关 + 列表双视图',
      colors: ['#EEF3F9', '#2563EB', '#10B981']
    },
    {
      id: '4',
      file: 'template-4.html',
      matchFiles: ['template-4.html'],
      name: '流体空间',
      sub: 'Apple HIG 纯净亚克力毛玻璃',
      colors: ['#F5F5F7', '#0071E3', '#34C759']
    },
    {
      id: '5',
      file: 'template-5.html',
      matchFiles: ['template-5.html'],
      name: '极客终端',
      sub: 'Cyber-IDE 双栏硬核控制台',
      colors: ['#0B0F14', '#22D3EE', '#4ADE80']
    }
  ];

  function detectCurrentTemplateId() {
    const path = (location.pathname.split('/').pop() || '').toLowerCase();
    for (const t of TEMPLATES) {
      if (t.matchFiles.includes(path)) return t.id;
    }
    return '1';
  }

  function findCurrentQuestionHash() {
    const els = document.querySelectorAll('[id^="q-"]');
    let bestId = '';
    for (const el of els) {
      if (!/^q-\d+$/.test(el.id)) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.top <= window.innerHeight * 0.45 && r.bottom > 90) {
        bestId = '#' + el.id;
        break;
      }
    }
    return bestId || ( /^#q-\d+$/.test(location.hash) ? location.hash : '' );
  }

  function mountGlobalTemplateSwitcher() {
    // Do not mount inside preview.html iframe comparison wrapper if user explicitly opened preview.html
    try {
      if (window.self !== window.top && window.top.location.pathname.endsWith('preview.html')) {
        return;
      }
    } catch (e) {}

    if (document.getElementById('iv-global-tpl-switcher')) return;

    const currentId = detectCurrentTemplateId();
    const host = document.createElement('div');
    host.id = 'iv-global-tpl-switcher';
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: 'open' });
    const seenHint = localStorage.getItem('ai_iv_seen_switcher') === '1';

    shadow.innerHTML = `
      <style>
        :host {
          all: initial;
          font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei", sans-serif;
        }
        .dock {
          position: fixed;
          right: 0;
          top: 44%;
          transform: translateY(-50%);
          z-index: 2147483000;
          display: flex;
          align-items: center;
        }
        .trigger {
          appearance: none;
          border: 1px solid rgba(255, 255, 255, 0.2);
          border-right: none;
          background: rgba(15, 23, 42, 0.82);
          backdrop-filter: blur(16px) saturate(180%);
          -webkit-backdrop-filter: blur(16px) saturate(180%);
          color: #f8fafc;
          padding: 10px 9px 10px 11px;
          border-radius: 14px 0 0 14px;
          cursor: pointer;
          box-shadow: -4px 8px 24px rgba(0, 0, 0, 0.24);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 4px;
          transition: transform 0.2s ease, opacity 0.2s ease, background 0.2s ease;
          opacity: 0.86;
          user-select: none;
        }
        .trigger:hover, .trigger.open {
          opacity: 1;
          background: rgba(30, 41, 59, 0.96);
          transform: translateX(-2px);
        }
        .trigger-icon {
          font-size: 15px;
          line-height: 1;
          position: relative;
        }
        .pulse-dot {
          position: absolute;
          top: -2px;
          right: -4px;
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #38bdf8;
          box-shadow: 0 0 0 0 rgba(56, 189, 248, 0.7);
          animation: pulse 1.8s infinite;
        }
        @keyframes pulse {
          0% { box-shadow: 0 0 0 0 rgba(56, 189, 248, 0.75); }
          70% { box-shadow: 0 0 0 7px rgba(56, 189, 248, 0); }
          100% { box-shadow: 0 0 0 0 rgba(56, 189, 248, 0); }
        }
        .trigger-label {
          writing-mode: vertical-rl;
          text-orientation: upright;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 1px;
          color: #e2e8f0;
        }
        .trigger-badge {
          font-size: 10px;
          font-weight: 800;
          background: linear-gradient(135deg, #3b82f6, #8b5cf6);
          color: #fff;
          border-radius: 99px;
          padding: 1px 5px;
          margin-top: 2px;
        }

        .backdrop {
          position: fixed;
          inset: 0;
          background: rgba(2, 6, 23, 0.42);
          backdrop-filter: blur(2px);
          -webkit-backdrop-filter: blur(2px);
          z-index: 2147482998;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.2s ease;
        }
        .backdrop.open {
          opacity: 1;
          pointer-events: auto;
        }

        .panel {
          position: fixed;
          right: 14px;
          top: 50%;
          transform: translateY(-50%) scale(0.96);
          width: min(330px, calc(100vw - 28px));
          background: rgba(15, 23, 42, 0.94);
          backdrop-filter: blur(24px) saturate(180%);
          -webkit-backdrop-filter: blur(24px) saturate(180%);
          border: 1px solid rgba(255, 255, 255, 0.14);
          border-radius: 20px;
          padding: 16px;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
          z-index: 2147483001;
          color: #f8fafc;
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.2s ease, transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .panel.open {
          opacity: 1;
          pointer-events: auto;
          transform: translateY(-50%) scale(1);
        }
        .panel-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 12px;
          padding-bottom: 10px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        }
        .panel-title {
          font-size: 14px;
          font-weight: 700;
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .m4-tag {
          font-size: 10px;
          font-weight: 800;
          padding: 2px 6px;
          border-radius: 6px;
          background: linear-gradient(135deg, #6366f1, #ec4899);
          color: #fff;
        }
        .close-btn {
          appearance: none;
          border: none;
          background: rgba(255, 255, 255, 0.08);
          color: #cbd5e1;
          width: 26px;
          height: 26px;
          border-radius: 50%;
          cursor: pointer;
          font-size: 14px;
          display: grid;
          place-items: center;
        }
        .close-btn:hover { background: rgba(255, 255, 255, 0.18); color: #fff; }

        .list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .item {
          appearance: none;
          width: 100%;
          text-align: left;
          border: 1px solid rgba(255, 255, 255, 0.09);
          background: rgba(255, 255, 255, 0.04);
          border-radius: 13px;
          padding: 10px 12px;
          cursor: pointer;
          color: #f1f5f9;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          transition: all 0.15s ease;
        }
        .item:hover {
          background: rgba(255, 255, 255, 0.1);
          border-color: rgba(255, 255, 255, 0.24);
          transform: translateX(-2px);
        }
        .item.active {
          background: rgba(59, 130, 246, 0.2);
          border-color: #60a5fa;
          box-shadow: 0 0 0 1px rgba(96, 165, 250, 0.35) inset;
        }
        .item-left {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
        }
        .swatches {
          display: flex;
          flex-direction: column;
          gap: 3px;
          flex-shrink: 0;
        }
        .sw-row {
          display: flex;
          gap: 3px;
        }
        .dot {
          width: 11px;
          height: 11px;
          border-radius: 4px;
          border: 1px solid rgba(255, 255, 255, 0.22);
        }
        .item-name {
          font-size: 13.5px;
          font-weight: 700;
          margin-bottom: 2px;
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .item-sub {
          font-size: 11.5px;
          color: #94a3b8;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .state-pill {
          font-size: 11px;
          font-weight: 700;
          color: #60a5fa;
          flex-shrink: 0;
        }
        .foot-tip {
          margin-top: 11px;
          font-size: 11px;
          color: #94a3b8;
          text-align: center;
          line-height: 1.45;
        }
      </style>

      <div class="backdrop" id="bd"></div>
      <div class="dock">
        <button class="trigger" id="trig" title="切换 5 套前端主题风格 (Alt+1~5)">
          <span class="trigger-icon">🎨${seenHint ? '' : '<span class="pulse-dot" id="pdot"></span>'}</span>
          <span class="trigger-label">风格</span>
          <span class="trigger-badge">${currentId}/5</span>
        </button>
      </div>

      <div class="panel" id="panel" role="dialog" aria-label="切换界面风格模板">
        <div class="panel-head">
          <div class="panel-title">
            <span>🎨 切换界面风格</span>
            <span class="m4-tag">5 套可选</span>
          </div>
          <button class="close-btn" id="closeBtn" aria-label="关闭">✕</button>
        </div>
        <div class="list">
          ${TEMPLATES.map((t) => {
            const isAct = t.id === currentId;
            return `
              <button class="item ${isAct ? 'active' : ''}" data-id="${t.id}" data-file="${t.file}">
                <div class="item-left">
                  <div class="swatches">
                    <div class="sw-row">
                      <span class="dot" style="background:${t.colors[0]}"></span>
                      <span class="dot" style="background:${t.colors[1]}"></span>
                    </div>
                  </div>
                  <div style="min-width:0">
                    <div class="item-name">${t.id}. ${t.name}</div>
                    <div class="item-sub">${t.sub}</div>
                  </div>
                </div>
                <span class="state-pill">${isAct ? '当前 ✓' : '切换 →'}</span>
              </button>
            `;
          }).join('')}
        </div>
        <div class="foot-tip">刷题掌握进度在 5 套界面间实时互通，浏览器会自动记住你的偏好风格</div>
      </div>
    `;

    const trig = shadow.getElementById('trig');
    const panel = shadow.getElementById('panel');
    const bd = shadow.getElementById('bd');
    const closeBtn = shadow.getElementById('closeBtn');

    function setOpen(open) {
      panel.classList.toggle('open', open);
      bd.classList.toggle('open', open);
      trig.classList.toggle('open', open);
      if (open) {
        localStorage.setItem('ai_iv_seen_switcher', '1');
        const pdot = shadow.getElementById('pdot');
        if (pdot) pdot.remove();
      }
    }

    trig.addEventListener('click', () => setOpen(!panel.classList.contains('open')));
    bd.addEventListener('click', () => setOpen(false));
    closeBtn.addEventListener('click', () => setOpen(false));

    function switchToTemplate(targetId) {
      const tpl = TEMPLATES.find((x) => x.id === String(targetId));
      if (!tpl) return;
      localStorage.setItem('ai_iv_preferred_tpl', tpl.id);
      if (tpl.id === currentId) {
        setOpen(false);
        return;
      }
      const qHash = findCurrentQuestionHash();
      // Compute target URL cleanly relative to current directory
      const dir = location.pathname.replace(/[^/]*$/, '');
      const destFile = tpl.id === '1' ? 'index.html' : tpl.file;
      location.href = dir + destFile + qHash;
    }

    shadow.querySelectorAll('.item').forEach((btn) => {
      btn.addEventListener('click', () => switchToTemplate(btn.dataset.id));
    });

    // Desktop keyboard shortcut Alt+1 .. Alt+5
    window.addEventListener('keydown', (e) => {
      if (e.altKey && ['1', '2', '3', '4', '5'].includes(e.key)) {
        e.preventDefault();
        switchToTemplate(e.key);
      } else if (e.key === 'Escape' && panel.classList.contains('open')) {
        setOpen(false);
      }
    });
  }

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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountGlobalTemplateSwitcher);
  } else {
    mountGlobalTemplateSwitcher();
  }

  window.InterviewEngine = {
    async init() {
      mountGlobalTemplateSwitcher();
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
      // Restore deep-link hash scroll (#q-N) smoothly after template DOM settles
      if (/^#q-\d+$/.test(location.hash)) {
        setTimeout(() => {
          const target = document.querySelector(location.hash);
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 180);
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
