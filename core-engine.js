/**
 * Shared Core Parser, Math/Mermaid Renderer & Global 5-Template + Dual-Edition Switcher
 * Supports both:
 *  - 'deep' (Default): 1 Foundation Guide (Chapter 0) + 4 Deep-Dive Volumes (4-Stage Progressive Explanations)
 *  - 'concise': Rapid Pre-Interview Cheat-Sheet Edition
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

  function getActiveEdition() {
    try {
      return localStorage.getItem('ai_iv_edition') === 'concise' ? 'concise' : 'deep';
    } catch (e) {
      return 'deep';
    }
  }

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
    return bestId || (/^#q-\d+$/.test(location.hash) ? location.hash : '');
  }

  function openAndScrollToChapterZero() {
    // Expand any collapsible intro section across all 5 templates and scroll to it
    const candidates = [
      document.getElementById('introDetails'),
      document.getElementById('introFold'),
      document.getElementById('intro'),
      document.getElementById('introBody'),
      document.getElementById('introContent')
    ];
    let targetEl = null;
    for (const el of candidates) {
      if (!el) continue;
      if (el.tagName === 'DETAILS') el.open = true;
      const parentDetails = el.closest && el.closest('details');
      if (parentDetails) parentDetails.open = true;
      const childDetails = el.querySelector && el.querySelector('details');
      if (childDetails) childDetails.open = true;
      if (!targetEl) targetEl = el;
    }
    // Also check custom fold components (e.g., template-1 .fold)
    document.querySelectorAll('details, .fold').forEach((d) => {
      if (d.textContent && (d.textContent.includes('导言') || d.textContent.includes('第 0 章'))) {
        if (d.tagName === 'DETAILS') d.open = true;
        d.classList.add('open', 'is-open');
        const btn = d.querySelector('button[aria-expanded="false"]');
        if (btn) btn.click();
        if (!targetEl) targetEl = d;
      }
    });

    if (targetEl) {
      setTimeout(() => {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function upgradeIntroLabelsForDeepEdition() {
    if (getActiveEdition() !== 'deep') return;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    const toUpdate = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.nodeValue && node.nodeValue.includes('导言 & 全景知识图谱')) {
        toUpdate.push(node);
      } else if (node.nodeValue && node.nodeValue.trim() === '导言与全景知识图谱') {
        toUpdate.push(node);
      }
    }
    toUpdate.forEach((n) => {
      n.nodeValue = n.nodeValue
        .replace('导言 & 全景知识图谱', '🛠️ 第 0 章：零基础 5 分钟底座扫盲 & 四卷总导航')
        .replace('导言与全景知识图谱', '🛠️ 第 0 章：零基础 5 分钟底座扫盲 & 四卷总导航');
    });
  }

  function mountGlobalTemplateSwitcher() {
    try {
      if (window.self !== window.top && window.top.location.pathname.endsWith('preview.html')) {
        return;
      }
    } catch (e) {}

    if (document.getElementById('iv-global-tpl-switcher')) return;

    const currentId = detectCurrentTemplateId();
    const currentEdition = getActiveEdition();
    const host = document.createElement('div');
    host.id = 'iv-global-tpl-switcher';
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: 'open' });
    const seenHint = localStorage.getItem('ai_iv_seen_switcher_v2') === '1';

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
          background: rgba(15, 23, 42, 0.84);
          backdrop-filter: blur(16px) saturate(180%);
          -webkit-backdrop-filter: blur(16px) saturate(180%);
          color: #f8fafc;
          padding: 10px 9px 10px 11px;
          border-radius: 14px 0 0 14px;
          cursor: pointer;
          box-shadow: -4px 8px 24px rgba(0, 0, 0, 0.26);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 4px;
          transition: transform 0.2s ease, opacity 0.2s ease, background 0.2s ease;
          opacity: 0.88;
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
          background: #34d399;
          box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.75);
          animation: pulse 1.8s infinite;
        }
        @keyframes pulse {
          0% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.8); }
          70% { box-shadow: 0 0 0 7px rgba(52, 211, 153, 0); }
          100% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0); }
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
          font-size: 9.5px;
          font-weight: 800;
          background: ${currentEdition === 'deep' ? 'linear-gradient(135deg, #059669, #10b981)' : 'linear-gradient(135deg, #d97706, #f59e0b)'};
          color: #fff;
          border-radius: 99px;
          padding: 1.5px 5px;
          margin-top: 2px;
        }

        .backdrop {
          position: fixed;
          inset: 0;
          background: rgba(2, 6, 23, 0.45);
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
          width: min(346px, calc(100vw - 28px));
          max-height: calc(100vh - 32px);
          overflow-y: auto;
          background: rgba(15, 23, 42, 0.95);
          backdrop-filter: blur(24px) saturate(180%);
          -webkit-backdrop-filter: blur(24px) saturate(180%);
          border: 1px solid rgba(255, 255, 255, 0.15);
          border-radius: 20px;
          padding: 15px;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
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
          margin-bottom: 11px;
          padding-bottom: 9px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        }
        .panel-title {
          font-size: 13.5px;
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

        .sec-label {
          font-size: 11px;
          font-weight: 700;
          color: #94a3b8;
          margin: 4px 0 7px;
          letter-spacing: 0.3px;
        }

        .ed-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 7px;
          margin-bottom: 9px;
        }
        .ed-btn {
          appearance: none;
          border: 1px solid rgba(255, 255, 255, 0.12);
          background: rgba(255, 255, 255, 0.04);
          border-radius: 11px;
          padding: 8px 9px;
          color: #cbd5e1;
          text-align: left;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .ed-btn:hover {
          background: rgba(255, 255, 255, 0.09);
          color: #fff;
        }
        .ed-btn.active {
          background: rgba(16, 185, 129, 0.18);
          border-color: #34d399;
          color: #fff;
        }
        .ed-name {
          font-size: 12.5px;
          font-weight: 700;
          margin-bottom: 2px;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .ed-desc {
          font-size: 10.5px;
          color: #94a3b8;
          line-height: 1.35;
        }

        .ch0-btn {
          appearance: none;
          width: 100%;
          border: 1px dashed rgba(56, 189, 248, 0.45);
          background: rgba(14, 165, 233, 0.12);
          color: #7dd3fc;
          border-radius: 10px;
          padding: 8px 11px;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          margin-bottom: 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          transition: background 0.15s ease;
        }
        .ch0-btn:hover {
          background: rgba(14, 165, 233, 0.22);
          color: #bae6fd;
        }

        .list {
          display: flex;
          flex-direction: column;
          gap: 7px;
        }
        .item {
          appearance: none;
          width: 100%;
          text-align: left;
          border: 1px solid rgba(255, 255, 255, 0.09);
          background: rgba(255, 255, 255, 0.04);
          border-radius: 12px;
          padding: 9px 11px;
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
        .sw-row {
          display: flex;
          gap: 3px;
          flex-shrink: 0;
        }
        .dot {
          width: 11px;
          height: 11px;
          border-radius: 4px;
          border: 1px solid rgba(255, 255, 255, 0.22);
        }
        .item-name {
          font-size: 13px;
          font-weight: 700;
          margin-bottom: 1px;
        }
        .item-sub {
          font-size: 11px;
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
          margin-top: 10px;
          font-size: 10.5px;
          color: #94a3b8;
          text-align: center;
          line-height: 1.4;
        }
      </style>

      <div class="backdrop" id="bd"></div>
      <div class="dock">
        <button class="trigger" id="trig" title="切换题库版本(四阶精讲/速背)与 5 套界面风格">
          <span class="trigger-icon">🎨${seenHint ? '' : '<span class="pulse-dot" id="pdot"></span>'}</span>
          <span class="trigger-label">风格·版本</span>
          <span class="trigger-badge">${currentEdition === 'deep' ? '精讲' : '速背'}</span>
        </button>
      </div>

      <div class="panel" id="panel" role="dialog" aria-label="切换内容版本与界面风格">
        <div class="panel-head">
          <div class="panel-title">
            <span>⚙️ 题库版本 &amp; 界面风格</span>
            <span class="m4-tag">双版本 · 5皮肤</span>
          </div>
          <button class="close-btn" id="closeBtn" aria-label="关闭">✕</button>
        </div>

        <div class="sec-label">📚 内容版本切换（20题进度互通）</div>
        <div class="ed-grid">
          <button class="ed-btn ${currentEdition === 'deep' ? 'active' : ''}" data-ed="deep">
            <div class="ed-name"><span>🌱 四阶精讲版</span><span>${currentEdition === 'deep' ? '✓' : ''}</span></div>
            <div class="ed-desc">第0章零基础导论 + 4大卷算例与零跳步证明</div>
          </button>
          <button class="ed-btn ${currentEdition === 'concise' ? 'active' : ''}" data-ed="concise">
            <div class="ed-name"><span>⚡ 考前速背版</span><span>${currentEdition === 'concise' ? '✓' : ''}</span></div>
            <div class="ed-desc">高频标准答案与60+追问要点速查</div>
          </button>
        </div>

        ${currentEdition === 'deep' ? `
          <button class="ch0-btn" id="ch0Btn">
            <span>🛠️ 直达《第 0 章：零基础 5 分钟底座扫盲》</span>
            <span>阅读 →</span>
          </button>
        ` : ''}

        <div class="sec-label">🎨 切换前端视觉模板（Alt + 1~5）</div>
        <div class="list">
          ${TEMPLATES.map((t) => {
            const isAct = t.id === currentId;
            return `
              <button class="item ${isAct ? 'active' : ''}" data-id="${t.id}" data-file="${t.file}">
                <div class="item-left">
                  <div class="sw-row">
                    <span class="dot" style="background:${t.colors[0]}"></span>
                    <span class="dot" style="background:${t.colors[1]}"></span>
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
        <div class="foot-tip">所有设备的偏好版本、主题皮肤与刷题掌握进度均自动记忆</div>
      </div>
    `;

    const trig = shadow.getElementById('trig');
    const panel = shadow.getElementById('panel');
    const bd = shadow.getElementById('bd');
    const closeBtn = shadow.getElementById('closeBtn');
    const ch0Btn = shadow.getElementById('ch0Btn');

    function setOpen(open) {
      panel.classList.toggle('open', open);
      bd.classList.toggle('open', open);
      trig.classList.toggle('open', open);
      if (open) {
        localStorage.setItem('ai_iv_seen_switcher_v2', '1');
        const pdot = shadow.getElementById('pdot');
        if (pdot) pdot.remove();
      }
    }

    trig.addEventListener('click', () => setOpen(!panel.classList.contains('open')));
    bd.addEventListener('click', () => setOpen(false));
    closeBtn.addEventListener('click', () => setOpen(false));

    if (ch0Btn) {
      ch0Btn.addEventListener('click', () => {
        setOpen(false);
        openAndScrollToChapterZero();
      });
    }

    shadow.querySelectorAll('.ed-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetEd = btn.dataset.ed;
        if (targetEd === currentEdition) {
          setOpen(false);
          return;
        }
        localStorage.setItem('ai_iv_edition', targetEd);
        const qHash = findCurrentQuestionHash();
        if (qHash) history.replaceState(null, '', qHash);
        location.reload();
      });
    });

    function switchToTemplate(targetId) {
      const tpl = TEMPLATES.find((x) => x.id === String(targetId));
      if (!tpl) return;
      localStorage.setItem('ai_iv_preferred_tpl', tpl.id);
      if (tpl.id === currentId) {
        setOpen(false);
        return;
      }
      const qHash = findCurrentQuestionHash();
      const dir = location.pathname.replace(/[^/]*$/, '');
      const destFile = tpl.id === '1' ? 'index.html' : tpl.file;
      location.href = dir + destFile + qHash;
    }

    shadow.querySelectorAll('.item').forEach((btn) => {
      btn.addEventListener('click', () => switchToTemplate(btn.dataset.id));
    });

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
    const codes = [];
    const maths = [];
    let text = String(title || '').replace(/\\\$/g, '@@ESCAPEDDOLLAR@@');

    text = text.replace(/`([^`]+)`/g, (_, c) => {
      const id = codes.length;
      codes.push(c);
      return `@@ICODE${id}@@`;
    });

    text = text.replace(/\$([^\$]+)\$/g, (_, tex) => {
      const id = maths.length;
      maths.push(tex.trim());
      return `@@IMATH${id}@@`;
    });

    let html = escapeHtml(text);

    html = html.replace(/@@ICODE(\d+)@@/g, (_, idx) => `<code>${escapeHtml(codes[Number(idx)])}</code>`);
    html = html.replace(/@@IMATH(\d+)@@/g, (_, idx) => {
      const tex = maths[Number(idx)];
      if (window.katex) {
        try {
          return window.katex.renderToString(tex, { displayMode: false, throwOnError: false, strict: false });
        } catch (e) {}
      }
      return escapeHtml(tex);
    });

    return html.replace(/@@ESCAPEDDOLLAR@@/g, '$');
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
          note: '分册导读',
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
            const fuTitle = sm[1].replace(/^🔥\s*/, '').trim();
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
      edition: getActiveEdition(),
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

  // Handle clicks on internal #intro links inside markdown (e.g. "请先阅读第 0 章：零基础核心底座扫盲")
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href="#intro"]');
    if (a) {
      e.preventDefault();
      openAndScrollToChapterZero();
    }
  });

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
        const activeMd =
          getActiveEdition() === 'concise' && window.INTERVIEW_MD_CONCISE
            ? window.INTERVIEW_MD_CONCISE
            : window.INTERVIEW_MD_DEEP || window.INTERVIEW_MD || '';
        cachedData = parseAll(activeMd);
      }

      setTimeout(() => {
        upgradeIntroLabelsForDeepEdition();
        if (location.hash === '#intro') {
          openAndScrollToChapterZero();
        } else if (/^#q-\d+$/.test(location.hash)) {
          const target = document.querySelector(location.hash);
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 180);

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
