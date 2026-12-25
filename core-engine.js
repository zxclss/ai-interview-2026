/**
 * Unified Multi-Track Interview Hub Engine (core-engine.js v5)
 * Powers all 5 responsive templates (Desktop / Tablet / Mobile) in a single GitHub Pages repo:
 *  - Track 'rcf' (Default): 散爆《逆向坍塌：F》(Rc:F) UE客户端开发（关卡&AI向）100题 + 岗位&简历深度匹配分析
 *  - Track 'ue107': UE / C++ / Lua 游戏客户端通用真题 107 题（原卷 102 题 + GAS 补充 5 题，大白话精解）
 *  - Track 'gameaipro': 《Game AI Pro》核心 18 章精读与 1:1 中英对照知识库（HTN / 单体&群体怪物 / NPC协战）
 *  - Track 'ai': 2026 AI 大模型算法 & Infra 高频 20 母题 (80+ 追问, 支持四阶精讲版 / 考前速背版)
 */
(function () {
  const VALID_TRACKS = ['rcf', 'ai', 'ue107', 'gameaipro'];

  const TRACKS = [
    {
      id: 'rcf',
      shortBadge: '散爆 Rc:F',
      icon: '🎮',
      name: '散爆《逆向坍塌：F》UE5 关卡&AI 100 题',
      pillLabel: '🎮 散爆 Rc:F · UE5关卡&AI (100题)',
      desc: '岗位&简历深度匹配报告 + 60题雷火项目深挖 + 40题PCG/动态事件/UE5核心'
    },
    {
      id: 'ue107',
      shortBadge: 'UE 107题',
      icon: '🔥',
      name: 'UE / C++ / Lua 通用真题 107 题（大白话版）',
      pillLabel: '🔥 UE/C++/Lua 真题 (107题)',
      desc: '原卷102题 + GAS补全5题 · 一句话大白话 + 生活比喻 + 图解避坑 + 口述模板'
    },
    {
      id: 'gameaipro',
      shortBadge: 'GameAIPro',
      icon: '🧠',
      name: '《Game AI Pro》核心 18 章精读与 1:1 双语',
      pillLabel: '🧠 Game AI Pro (18章双语)',
      desc: 'HTN框架 / 单体&群体怪物表现 / NPC协战 · 免精读速通总结 + 102万字1:1中英对照'
    },
    {
      id: 'ai',
      shortBadge: 'AI 大模型',
      icon: '🤖',
      name: '2026 AI 大模型 & Infra 高频 20 母题',
      pillLabel: '🤖 AI 大模型 & Infra (20母题)',
      desc: '第0章零基础底座导论 + 四阶精讲/速背双版本 + 60+深水区连环追问'
    }
  ];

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

  function getActiveTrack() {
    try {
      const params = new URLSearchParams(location.search);
      const qTrack = (params.get('track') || '').toLowerCase();
      if (VALID_TRACKS.includes(qTrack)) {
        localStorage.setItem('ai_iv_track', qTrack);
        return qTrack;
      }
      const saved = localStorage.getItem('ai_iv_track');
      if (VALID_TRACKS.includes(saved)) return saved;
    } catch (e) {}
    return 'rcf';
  }

  function getActiveEdition() {
    try {
      return localStorage.getItem('ai_iv_edition') === 'concise' ? 'concise' : 'deep';
    } catch (e) {
      return 'deep';
    }
  }

  function getActiveGapEdition() {
    try {
      return localStorage.getItem('ai_iv_edition_gap') === 'deep' ? 'deep' : 'concise';
    } catch (e) {
      return 'concise';
    }
  }

  function switchTrack(targetTrack) {
    if (!VALID_TRACKS.includes(targetTrack)) return;
    const current = getActiveTrack();
    try {
      localStorage.setItem('ai_iv_track', targetTrack);
    } catch (e) {}
    const url = new URL(location.href);
    url.searchParams.set('track', targetTrack);
    url.hash = '';
    if (targetTrack === current && location.search.includes('track=' + targetTrack)) {
      location.reload();
    } else {
      location.href = url.toString();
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

  function openAndScrollToIntro() {
    const candidates = [
      document.getElementById('introPanel'),
      document.getElementById('introDetails'),
      document.getElementById('introFold'),
      document.getElementById('intro'),
      document.getElementById('introBody'),
      document.getElementById('introContent'),
      document.getElementById('guides')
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
    document.querySelectorAll('details, .fold').forEach((d) => {
      if (
        d.textContent &&
        (d.textContent.includes('导言') ||
          d.textContent.includes('第 0 章') ||
          d.textContent.includes('必读总纲') ||
          d.textContent.includes('深度匹配'))
      ) {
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
        if (window.InterviewEngine && typeof window.InterviewEngine.renderMermaid === 'function') {
          const isDarkBg = getComputedStyle(document.body).backgroundColor.match(/\d+/g);
          const lum = isDarkBg ? (Number(isDarkBg[0]) + Number(isDarkBg[1]) + Number(isDarkBg[2])) / 3 : 20;
          window.InterviewEngine.renderMermaid(lum < 128 ? 'dark' : 'default');
        }
      }, 80);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function mountHeroTrackBar() {
    if (document.getElementById('iv-hero-track-bar')) return;

    const tplId = detectCurrentTemplateId();
    let anchor = null;
    let mode = 'prepend';

    if (tplId === '2') {
      anchor = document.querySelector('.hero-inner') || document.querySelector('.hero');
      mode = 'prepend';
    } else if (tplId === '3') {
      anchor = document.querySelector('.hero-strip');
      mode = 'before';
    } else if (tplId === '4') {
      anchor = document.querySelector('.hero-copy') || document.querySelector('.hero');
      mode = 'prepend';
    } else if (tplId === '5') {
      anchor = document.querySelector('#app .hero') || document.querySelector('.hero');
      mode = 'before';
    } else {
      anchor = document.querySelector('.hero');
      mode = 'prepend';
    }

    if (!anchor) return;

    const activeTrack = getActiveTrack();
    const activeEdition = getActiveEdition();
    const host = document.createElement('div');
    host.id = 'iv-hero-track-bar';
    host.style.display = 'block';
    host.style.width = '100%';
    host.style.marginBottom = tplId === '3' || tplId === '5' ? '14px' : '16px';

    if (mode === 'before' && anchor.parentNode) {
      anchor.parentNode.insertBefore(host, anchor);
    } else {
      anchor.insertBefore(host, anchor.firstChild);
    }

    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host {
          all: initial;
          display: block;
          font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei", sans-serif;
        }
        .bar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 7px 9px;
          border-radius: 14px;
          background: rgba(15, 23, 42, 0.82);
          backdrop-filter: blur(14px) saturate(160%);
          -webkit-backdrop-filter: blur(14px) saturate(160%);
          border: 1px solid rgba(148, 163, 184, 0.25);
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
        }
        .tabs {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
        }
        .tab-label {
          font-size: 11px;
          font-weight: 700;
          color: #94a3b8;
          padding: 0 4px 0 6px;
          user-select: none;
        }
        .tab {
          appearance: none;
          border: 1px solid rgba(255, 255, 255, 0.1);
          background: rgba(255, 255, 255, 0.05);
          color: #cbd5e1;
          font-size: 12.5px;
          font-weight: 700;
          padding: 6px 12px;
          border-radius: 10px;
          cursor: pointer;
          transition: all 0.16s ease;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          line-height: 1.25;
        }
        .tab:hover {
          background: rgba(255, 255, 255, 0.12);
          color: #fff;
        }
        .tab.active-rcf {
          background: linear-gradient(135deg, #4f46e5, #7c3aed);
          border-color: rgba(167, 139, 250, 0.7);
          color: #fff;
          box-shadow: 0 4px 14px rgba(99, 102, 241, 0.4);
        }
        .tab.active-ai {
          background: linear-gradient(135deg, #0284c7, #059669);
          border-color: rgba(52, 211, 153, 0.65);
          color: #fff;
          box-shadow: 0 4px 14px rgba(16, 185, 129, 0.35);
        }
        .tab.active-ue107 {
          background: linear-gradient(135deg, #ea580c, #d97706);
          border-color: rgba(251, 191, 36, 0.7);
          color: #fff;
          box-shadow: 0 4px 14px rgba(234, 88, 12, 0.4);
        }
        .tab.active-gameaipro {
          background: linear-gradient(135deg, #0d9488, #2563eb);
          border-color: rgba(45, 212, 191, 0.7);
          color: #fff;
          box-shadow: 0 4px 14px rgba(13, 148, 136, 0.4);
        }
        .actions-wrap {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
        }
        .action-btn {
          appearance: none;
          text-decoration: none;
          border: 1px dashed rgba(251, 191, 36, 0.55);
          background: rgba(245, 158, 11, 0.14);
          color: #fde68a;
          font-size: 12px;
          font-weight: 700;
          padding: 6px 11px;
          border-radius: 10px;
          cursor: pointer;
          transition: all 0.16s ease;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          line-height: 1.25;
        }
        .action-btn:hover {
          background: rgba(245, 158, 11, 0.25);
          color: #fff;
        }
        .action-btn.action-standalone {
          border-style: solid;
          border-color: rgba(56, 189, 248, 0.55);
          background: rgba(14, 165, 233, 0.16);
          color: #bae6fd;
        }
        .action-btn.action-standalone:hover {
          background: rgba(14, 165, 233, 0.3);
          color: #fff;
        }
        @media (max-width: 680px) {
          .bar {
            flex-direction: column;
            align-items: stretch;
            padding: 8px;
          }
          .tab-label { display: none; }
          .tabs {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 5px;
          }
          .tab {
            justify-content: center;
            font-size: 11px;
            padding: 7px 4px;
            text-align: center;
          }
          .actions-wrap {
            width: 100%;
          }
          .action-btn {
            justify-content: center;
            flex: 1;
          }
        }
      </style>
      <div class="bar" role="navigation" aria-label="多岗位题库切换栏">
        <div class="tabs">
          <span class="tab-label">🗂️ 专题库：</span>
          <button type="button" class="tab ${activeTrack === 'rcf' ? 'active-rcf' : ''}" data-track="rcf">
            <span>🎮 散爆 Rc:F (100题)</span>
          </button>
          <button type="button" class="tab ${activeTrack === 'ue107' ? 'active-ue107' : ''}" data-track="ue107">
            <span>🔥 UE/C++/Lua (107题)</span>
          </button>
          <button type="button" class="tab ${activeTrack === 'gameaipro' ? 'active-gameaipro' : ''}" data-track="gameaipro">
            <span>🧠 Game AI Pro (18章)</span>
          </button>
          <button type="button" class="tab ${activeTrack === 'ai' ? 'active-ai' : ''}" data-track="ai">
            <span>🤖 AI 大模型 (20母题)</span>
          </button>
        </div>
        <div class="actions-wrap">
        ${
          activeTrack === 'rcf'
            ? `<button type="button" class="action-btn" id="jumpIntroBtn">📊 展开《散爆 Rc:F 岗位拆解 &amp; 简历匹配分析》→</button>`
            : activeTrack === 'ue107'
            ? `<button type="button" class="action-btn" id="jumpIntroBtn">📖 导读 &amp; 3处原卷勘误 →</button>
               <a class="action-btn action-standalone" href="./ue-107/">⚡ 独立精读/速刷版 ↗</a>`
            : activeTrack === 'gameaipro'
            ? `<button type="button" class="action-btn" id="jumpIntroBtn">🗺️ 四步通关路线 →</button>
               <a class="action-btn action-standalone" href="./game-ai-pro/">📖 独立双语阅读器（双栏/纯中/速通）↗</a>`
            : `<button type="button" class="action-btn" id="jumpIntroBtn">🛠️ 直达《${activeEdition === 'deep' ? '第 0 章：零基础底座扫盲' : '全景知识导言'}》→</button>`
        }
        </div>
      </div>
    `;

    shadow.querySelectorAll('.tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.getAttribute('data-track');
        if (t && t !== activeTrack) switchTrack(t);
      });
    });

    const jumpBtn = shadow.getElementById('jumpIntroBtn');
    if (jumpBtn) {
      jumpBtn.addEventListener('click', () => openAndScrollToIntro());
    }
  }

  function applyTrackBranding(parsedData) {
    const activeTrack = getActiveTrack();
    mountHeroTrackBar();

    if (activeTrack === 'ai') {
      if (getActiveEdition() === 'deep') {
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
      return;
    }

    // Branding adaptation for Track 'gameaipro' (《Game AI Pro》核心 18 章精读与 1:1 双语)
    if (activeTrack === 'gameaipro') {
      const gapEd = getActiveGapEdition();
      document.title = '《Game AI Pro》核心 18 章精读与 1:1 中英对照知识库（HTN / 怪物表现 / NPC协战）';
      const totalQ = (parsedData && parsedData.questions && parsedData.questions.length) || 18;
      const totalMod = (parsedData && parsedData.modules && parsedData.modules.length) || 4;
      const tplId = detectCurrentTemplateId();

      const searchInput = document.getElementById('searchInput');
      if (searchInput) {
        searchInput.setAttribute(
          'placeholder',
          '搜索 HTN、MTR、Expected Effects、功夫圈、往日不再战线、艾莉协战、动画解耦、EQS…'
        );
      }

      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      const textUpdates = [];
      while (walker.nextNode()) {
        const n = walker.currentNode;
        const v = n.nodeValue || '';
        if (
          v.includes('导言 & 全景知识图谱') ||
          v.trim() === '导言与全景知识图谱' ||
          v.includes('01 — 20') ||
          v.includes('高频 20 题 · 深水区追问') ||
          v.includes('20 题闯关地图')
        ) {
          textUpdates.push(n);
        }
      }
      textUpdates.forEach((n) => {
        n.nodeValue = n.nodeValue
          .replace('导言 & 全景知识图谱', '🗺️ 必读总纲：《Game AI Pro》四步通关精读路线（含独立四模式双语阅读器入口）')
          .replace('导言与全景知识图谱', '🗺️ 必读总纲：《Game AI Pro》四步通关精读路线（含独立四模式双语阅读器入口）')
          .replace('01 — 20', '01 — ' + totalQ)
          .replace('高频 20 题 · 深水区追问', '核心 18 章 · ' + (gapEd === 'deep' ? '精粹总结 + 1:1 中英对照全文' : '免精读高密度速通总结'))
          .replace('20 题闯关地图', totalQ + ' 章精读地图');
      });

      if (tplId === '1') {
        const eyebrow = document.querySelector('.hero .eyebrow');
        if (eyebrow) eyebrow.innerHTML = '<span class="eyebrow-dot"></span>GAME AI PRO · 18 章 3A 名篇 · HTN / 怪物表现 / NPC 协战';
        const h1 = document.querySelector('.hero h1');
        if (h1) h1.innerHTML = '<span class="gradient">《Game AI Pro》核心 18 章</span><br />高密度精粹总结 &amp; 1:1 中英对照';
        const lead = document.querySelector('.hero-lead');
        if (lead) {
          lead.textContent =
            '聚焦 HTN 与混合决策框架、单体怪物反应与动画解耦、群体怪物围攻与战线调度、NPC 协战四大核心场景。总计 102 万字、89 张原书高清插图，支持免精读速通与 1:1 双语对照无缝切换！';
        }
        const fuNote = document.getElementById('statFollowups');
        if (fuNote) {
          fuNote.textContent = '89张原书插图 · 24张架构图';
          const card = fuNote.closest('.stat-card');
          if (card) {
            const lbl = card.querySelector('.stat-label');
            const val = card.querySelector('.stat-value');
            if (lbl) lbl.textContent = '1:1 双语字数';
            if (val) val.textContent = '102万';
          }
        }
        const footerFirst = document.querySelector('.footer span:first-child');
        if (footerFirst) {
          footerFirst.innerHTML = '<strong>《Game AI Pro》核心 18 章双语知识库</strong> · 支持 5 套模板与 /game-ai-pro/ 独立双栏阅读器';
        }
        const brandStrong = document.querySelector('.topbar strong, .brand strong');
        if (brandStrong && brandStrong.textContent.includes('AI')) {
          brandStrong.textContent = 'Game AI Pro · 核心 18 章双语精读';
        }
      } else if (tplId === '2') {
        const eb = document.querySelector('.hero .eyebrow span:last-child');
        if (eb) eb.textContent = 'Game AI Pro 四卷精选 18 章 · 纸墨书院精读版';
        const h1 = document.querySelector('.hero h1');
        if (h1) {
          h1.innerHTML =
            '<span>《Game AI Pro》精选 <em>18 章</em></span>' +
            '<span><em>免精读</em>速通总结 · <em>1:1</em> 逐段中英对照</span>';
        }
        const lede = document.querySelector('.hero-lede');
        if (lede) {
          lede.textContent =
            '涵盖 HTN 分层任务网络、单体怪物感知与动画关注点分离、突破功夫圈与往日不再小队战线、最后生还者艾莉与 FF15 协战导演。';
        }
        const secondStat = document.querySelectorAll('.hero-stats .hero-stat')[1];
        if (secondStat) {
          const val = secondStat.querySelector('.hero-stat-value');
          const lbl = secondStat.querySelector('.hero-stat-label');
          if (val) val.innerHTML = '<span>102</span><small>万字</small>';
          if (lbl) lbl.textContent = '89张原图 + 1:1双语';
        }
      } else if (tplId === '3') {
        const bt = document.querySelector('.brand-title');
        if (bt) bt.textContent = '《Game AI Pro》核心 18 章精读';
        const bs = document.querySelector('.brand-subtitle');
        if (bs) bs.textContent = 'HTN / 群怪表现 / NPC协战 · 章节要点闯关';
        const hk = document.querySelector('.hero-kicker');
        if (hk) hk.textContent = '🧠 GAME AI PRO · 18 CHAPTERS MASTERCLASS';
        const ht = document.querySelector('.hero-title');
        if (ht) ht.textContent = '8 分钟速通一章 3A 游戏 AI 工业级架构';
        const hd = document.querySelector('.hero-desc');
        if (hd) hd.textContent = '先看章节定位自测核心设计思路，再翻开 3000 字精粹总结或打开独立双栏双语阅读器沉浸精读！';
        const sf = document.getElementById('statFollowups');
        if (sf) {
          sf.textContent = '89图';
          const sp = sf.nextElementSibling;
          if (sp) sp.textContent = '102万字';
        }
      } else if (tplId === '4') {
        const eb = document.querySelector('.hero-eyebrow');
        if (eb) eb.innerHTML = '<span class="eyebrow-dot"></span>《Game AI Pro》全四卷核心 18 章双语精读';
        const h1 = document.querySelector('.hero h1');
        if (h1) h1.innerHTML = '18 篇 3A 游戏 AI 经典<br><span class="grad">速通总结免精读 · 1:1 双语零门槛</span>';
        const lead = document.querySelector('.hero-lead');
        if (lead) {
          lead.textContent =
            '聚焦 HTN 决策框架、单体与群体怪物表现、NPC 协战四大板块，附独立四模式（速通/上下/左右双栏/纯中文）阅读器入口。';
        }
        const sf = document.getElementById('statFollowups');
        if (sf) {
          sf.textContent = '89图';
          const sp = sf.nextElementSibling;
          if (sp) sp.textContent = '102万字';
        }
      } else if (tplId === '5') {
        const tt = document.querySelector('.terminal-title');
        if (tt) tt.textContent = 'zsh — ~/interview-hub/game-ai-pro-18';
        const cmd = document.querySelector('.hero-command');
        if (cmd) {
          cmd.innerHTML =
            '<span class="prompt-sign">➜</span> <span class="command">./game-ai-pro</span> --htn --monster-squad --buddy-ai --chapters ' +
            totalQ;
        }
        const ht = document.getElementById('heroTitle');
        if (ht) ht.innerHTML = '《Game AI Pro》核心 <span class="accent">18 章</span>精粹总结与 1:1 双语译文';
        const lead = document.querySelector('.hero-lead');
        if (lead) {
          lead.textContent =
            '涵盖 HTN 规划器、AI 与动画解耦、突破功夫圈、往日不再小队协同、最后生还者感染者/人类/艾莉协战、龙腾世纪效用 BDS 与 FF15 Meta-AI。';
        }
        const sf = document.getElementById('statFollowups');
        if (sf) {
          sf.textContent = '89 FIGS';
          const sp = sf.nextElementSibling;
          if (sp) sp.textContent = '1.02M CHARS';
        }
        const sm = document.getElementById('statModules');
        if (sm) sm.textContent = String(totalMod);
      }
      return;
    }

    // Branding adaptation for Track 'ue107' (UE / C++ / Lua 通用真题 107 题大白话版)
    if (activeTrack === 'ue107') {
      document.title = 'UE / C++ / Lua 游戏客户端通用真题 107 题 · 大白话通俗精解';
      const totalQ = (parsedData && parsedData.questions && parsedData.questions.length) || 107;
      const totalMod = (parsedData && parsedData.modules && parsedData.modules.length) || 8;
      const tplId = detectCurrentTemplateId();

      const searchInput = document.getElementById('searchInput');
      if (searchInput) {
        searchInput.setAttribute(
          'placeholder',
          '搜索 虚函数、std::move、Lua三色标记、UE5.4 GC、RPC、Root Motion、GAS、延迟渲染…'
        );
      }

      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      const textUpdates = [];
      while (walker.nextNode()) {
        const n = walker.currentNode;
        const v = n.nodeValue || '';
        if (
          v.includes('导言 & 全景知识图谱') ||
          v.trim() === '导言与全景知识图谱' ||
          v.includes('01 — 20') ||
          v.includes('四大模块 · Bento 快捷导航') ||
          v.includes('高频 20 题 · 深水区追问') ||
          v.includes('20 题闯关地图')
        ) {
          textUpdates.push(n);
        }
      }
      textUpdates.forEach((n) => {
        n.nodeValue = n.nodeValue
          .replace('导言 & 全景知识图谱', '📖 必读总纲：原卷 3 处勘误速查 + 八大模块全景导航（含独立精读版入口）')
          .replace('导言与全景知识图谱', '📖 必读总纲：原卷 3 处勘误速查 + 八大模块全景导航（含独立精读版入口）')
          .replace('01 — 20', '01 — ' + totalQ)
          .replace('四大模块 · Bento 快捷导航', '八大模块 · Bento 快捷导航')
          .replace('高频 20 题 · 深水区追问', '通用真题 107 题 · 大白话通俗精解')
          .replace('20 题闯关地图', totalQ + ' 题闯关地图');
      });

      if (tplId === '1') {
        const eyebrow = document.querySelector('.hero .eyebrow');
        if (eyebrow) eyebrow.innerHTML = '<span class="eyebrow-dot"></span>UE / C++ / LUA · 102 原题 + 5 GAS 补全 · 人人能读懂';
        const h1 = document.querySelector('.hero h1');
        if (h1) h1.innerHTML = '<span class="gradient">UE / C++ / Lua 通用真题</span><br />107 题大白话通俗精解手册';
        const lead = document.querySelector('.hero-lead');
        if (lead) {
          lead.textContent =
            '完整收录 C++、Lua/UnLua、UE 核心、AI 与寻路、网络同步、动画系统、图形学共 102 道真题，并贴心补全原卷留白的 GAS 高频 5 题。每题均配一句话大白话、生活比喻、避坑提醒与口述模板！';
        }
        const fuNote = document.getElementById('statFollowups');
        if (fuNote) {
          fuNote.textContent = '102道原卷真题 + 5道GAS补全';
          const card = fuNote.closest('.stat-card');
          if (card) {
            const lbl = card.querySelector('.stat-label');
            const val = card.querySelector('.stat-value');
            if (lbl) lbl.textContent = '原卷 + 补全';
            if (val) val.textContent = '102+5';
          }
        }
        const footerFirst = document.querySelector('.footer span:first-child');
        if (footerFirst) {
          footerFirst.innerHTML = '<strong>UE / C++ / Lua 通用面试真题 107 题</strong> · 大白话精解版 / 支持 5 套模板与独立速刷版';
        }
        const brandStrong = document.querySelector('.topbar strong, .brand strong');
        if (brandStrong && brandStrong.textContent.includes('AI')) {
          brandStrong.textContent = 'UE / C++ / Lua 107题 · 通俗精解';
        }
      } else if (tplId === '2') {
        const eb = document.querySelector('.hero .eyebrow span:last-child');
        if (eb) eb.textContent = 'UE / C++ / Lua 游戏客户端通用真题 · 纸墨书院精读版';
        const h1 = document.querySelector('.hero h1');
        if (h1) {
          h1.innerHTML =
            '<span>UE / C++ / Lua 真题<em>107 题</em></span>' +
            '<span><em>大白话</em>生活比喻 · <em>零门槛</em>源码精解</span>';
        }
        const lede = document.querySelector('.hero-lede');
        if (lede) {
          lede.textContent =
            '涵盖 C++、Lua/UnLua、UE 核心、AI、网络同步、动画、图形学与 GAS 八大板块。把枯燥八股翻译成人话，附原卷 3 处勘误与面试口述模板。';
        }
        const secondStat = document.querySelectorAll('.hero-stats .hero-stat')[1];
        if (secondStat) {
          const val = secondStat.querySelector('.hero-stat-value');
          const lbl = secondStat.querySelector('.hero-stat-label');
          if (val) val.innerHTML = '<span>102+5</span><small>题</small>';
          if (lbl) lbl.textContent = '原卷真题 + GAS补全';
        }
      } else if (tplId === '3') {
        const bt = document.querySelector('.brand-title');
        if (bt) bt.textContent = 'UE / C++ / Lua 通用真题 107 题';
        const bs = document.querySelector('.brand-subtitle');
        if (bs) bs.textContent = '102原题 + 5 GAS补全 · 大白话冲刺牌组闯关';
        const hk = document.querySelector('.hero-kicker');
        if (hk) hk.textContent = '🔥 UE · C++ · LUA · 107 Q&A SPRINT';
        const ht = document.querySelector('.hero-title');
        if (ht) ht.textContent = '用大白话吃透 107 道游戏开发高频真题';
        const hd = document.querySelector('.hero-desc');
        if (hd) hd.textContent = '先看面试官原题自己想思路，再翻卡核对一句话大白话、底层原理与口述模板！';
        const sf = document.getElementById('statFollowups');
        if (sf) {
          sf.textContent = '102+5';
          const sp = sf.nextElementSibling;
          if (sp) sp.textContent = '原卷+GAS';
        }
      } else if (tplId === '4') {
        const eb = document.querySelector('.hero-eyebrow');
        if (eb) eb.innerHTML = '<span class="eyebrow-dot"></span>UE / C++ / Lua 游戏开发大白话精解';
        const h1 = document.querySelector('.hero h1');
        if (h1) h1.innerHTML = '107 道高频真题<br><span class="grad">大白话秒懂 · 底层原理一次通透</span>';
        const lead = document.querySelector('.hero-lead');
        if (lead) {
          lead.textContent =
            '八大模块全覆盖：C++、Lua/UnLua、UE 核心与 GC、AI 寻路、网络同步、动画系统、图形学与 GAS 补全，附独立精读/考前速刷版入口。';
        }
        const sf = document.getElementById('statFollowups');
        if (sf) {
          sf.textContent = '102+5';
          const sp = sf.nextElementSibling;
          if (sp) sp.textContent = '原卷+GAS';
        }
      } else if (tplId === '5') {
        const tt = document.querySelector('.terminal-title');
        if (tt) tt.textContent = 'zsh — ~/interview-hub/ue-cpp-lua-107';
        const cmd = document.querySelector('.hero-command');
        if (cmd) {
          cmd.innerHTML =
            '<span class="prompt-sign">➜</span> <span class="command">./interview</span> --track ue107 --cpp-lua-ue-net-anim --questions ' +
            totalQ;
        }
        const ht = document.getElementById('heroTitle');
        if (ht) ht.innerHTML = 'UE / C++ / Lua 通用真题 <span class="accent">107 题</span>大白话精解';
        const lead = document.querySelector('.hero-lead');
        if (lead) {
          lead.textContent =
            '原卷 102 题 + GAS 高频补全 5 题，覆盖八大核心模块。每题含一句话大白话、生活比喻、ASCII 示意图、避坑指南与口述模板。';
        }
        const sf = document.getElementById('statFollowups');
        if (sf) {
          sf.textContent = '102+5';
          const sp = sf.nextElementSibling;
          if (sp) sp.textContent = 'ORIG+GAS';
        }
        const sm = document.getElementById('statModules');
        if (sm) sm.textContent = String(totalMod);
      }
      return;
    }

    // Branding adaptation for Track 'rcf' (散爆《逆向坍塌：F》UE5 关卡&AI 100题)
    document.title = '散爆《逆向坍塌：F》UE5客户端（关卡&AI向）100道定制面试题与深度题解';

    const totalQ = (parsedData && parsedData.questions && parsedData.questions.length) || 100;
    const totalMod = (parsedData && parsedData.modules && parsedData.modules.length) || 10;
    const tplId = detectCurrentTemplateId();

    // Update search inputs across all templates
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
      searchInput.setAttribute(
        'placeholder',
        '搜索 StateTree、MassEntity、3D SVO、Attack Token、PCG、GOAP、UMG…'
      );
    }

    // Upgrade Intro section titles across all templates
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    const textUpdates = [];
    while (walker.nextNode()) {
      const n = walker.currentNode;
      const v = n.nodeValue || '';
      if (
        v.includes('导言 & 全景知识图谱') ||
        v.trim() === '导言与全景知识图谱' ||
        v.includes('01 — 20') ||
        v.includes('四大模块 · Bento 快捷导航') ||
        v.includes('高频 20 题 · 深水区追问') ||
        v.includes('20 题闯关地图')
      ) {
        textUpdates.push(n);
      }
    }
    textUpdates.forEach((n) => {
      n.nodeValue = n.nodeValue
        .replace('导言 & 全景知识图谱', '📊 必读总纲：散爆《逆向坍塌：F》岗位深度拆解、简历匹配矩阵与社招策略')
        .replace('导言与全景知识图谱', '📊 必读总纲：散爆《逆向坍塌：F》岗位深度拆解、简历匹配矩阵与社招策略')
        .replace('01 — 20', '01 — ' + totalQ)
        .replace('四大模块 · Bento 快捷导航', '十大模块 · Bento 快捷导航')
        .replace('高频 20 题 · 深水区追问', '定制 100 题 · 深度工程题解')
        .replace('20 题闯关地图', totalQ + ' 题闯关地图');
    });

    if (tplId === '1') {
      const eyebrow = document.querySelector('.hero .eyebrow');
      if (eyebrow) eyebrow.innerHTML = '<span class="eyebrow-dot"></span>2026 · MICA TEAM · 散爆《逆向坍塌：F》社招专项';
      const h1 = document.querySelector('.hero h1');
      if (h1) h1.innerHTML = '<span class="gradient">散爆 Rc:F（关卡&amp;AI向）</span><br />100 道定制面试题与深度题解';
      const lead = document.querySelector('.hero-lead');
      if (lead) {
        lead.textContent =
          '60% 网易雷火《界外狂潮》简历项目极限深挖（Q1–Q60） + 40%《逆向坍塌：F》PCG 关卡生成、动态事件导演、GOAP 与 UE5 客户端核心（Q61–Q100）。开启自测模式，手机/电脑随时刷题。';
      }
      const fuNote = document.getElementById('statFollowups');
      if (fuNote) {
        fuNote.textContent = '60题简历深挖 · 40题岗位与UE5架构';
        const card = fuNote.closest('.stat-card');
        if (card) {
          const lbl = card.querySelector('.stat-label');
          const val = card.querySelector('.stat-value');
          if (lbl) lbl.textContent = 'RESUME : JD';
          if (val) val.textContent = '60:40';
        }
      }
      const footerFirst = document.querySelector('.footer span:first-child');
      if (footerFirst) {
        footerFirst.innerHTML = '<strong>散爆《逆向坍塌：F》UE5 关卡&amp;AI 题库</strong> · 100 定制题 / 附深度匹配分析';
      }
      const brandStrong = document.querySelector('.topbar strong, .brand strong');
      if (brandStrong && brandStrong.textContent.includes('AI')) {
        brandStrong.textContent = '散爆 Rc:F · UE5 关卡&AI 100题';
      }
    } else if (tplId === '2') {
      const eb = document.querySelector('.hero .eyebrow span:last-child');
      if (eb) eb.textContent = '2026 · 散爆网络《逆向坍塌：F》专项 · 纸墨书院精读版';
      const h1 = document.querySelector('.hero h1');
      if (h1) {
        h1.innerHTML =
          '<span>散爆 Rc:F（关卡&amp;AI向）<em>100 题</em></span>' +
          '<span><em>60%</em> 简历项目深挖 · <em>40%</em> 岗位与 UE5 架构</span>';
      }
      const lede = document.querySelector('.hero-lede');
      if (lede) {
        lede.textContent =
          '针对散爆首款全面转向 UE5 的旗舰新作《逆向坍塌：F》（4人合作 TPS PVE 搜打撤）深度定制。逐题拆解面试官考察意图与工程题解，支持自测背题与多端阅读。';
      }
      const secondStat = document.querySelectorAll('.hero-stats .hero-stat')[1];
      if (secondStat) {
        const val = secondStat.querySelector('.hero-stat-value');
        const lbl = secondStat.querySelector('.hero-stat-label');
        if (val) val.innerHTML = '<span>60:40</span><small>比</small>';
        if (lbl) lbl.textContent = '简历深挖 : 岗位需求';
      }
    } else if (tplId === '3') {
      const bt = document.querySelector('.brand-title');
      if (bt) bt.textContent = '散爆《逆向坍塌：F》面试 100 题';
      const bs = document.querySelector('.brand-subtitle');
      if (bs) bs.textContent = '60% 雷火简历深挖 + 40% 岗位&UE5架构 · 冲刺牌组闯关';
      const hk = document.querySelector('.hero-kicker');
      if (hk) hk.textContent = '⚡ MICA TEAM · RC:F INTERVIEW SPRINT';
      const ht = document.querySelector('.hero-title');
      if (ht) ht.textContent = '把 100 道定制真题，练成你的肌肉记忆';
      const hd = document.querySelector('.hero-desc');
      if (hd) hd.textContent = '先看面试官提问独立口述，再翻开考察意图与深度工程题解；拿下一题就点亮一颗绿点！';
      const sf = document.getElementById('statFollowups');
      if (sf) {
        sf.textContent = '60:40';
        const sp = sf.nextElementSibling;
        if (sp) sp.textContent = '简历:岗位';
      }
    } else if (tplId === '4') {
      const eb = document.querySelector('.hero-eyebrow');
      if (eb) eb.innerHTML = '<span class="eyebrow-dot"></span>散爆《逆向坍塌：F》社招通关手册';
      const h1 = document.querySelector('.hero h1');
      if (h1) h1.innerHTML = '100 道定制真题<br><span class="grad">60% 简历深挖 · 40% 岗位架构</span>';
      const lead = document.querySelector('.hero-lead');
      if (lead) {
        lead.textContent =
          '从雷火大地图 StateTree / MassEntity / 3D SVO 极限追问，到散爆 Rc:F 的 UE5 PCG、搜打撤动态事件导演与客户端架构，用自测模式把「做过」变成「讲透」。';
      }
      const sf = document.getElementById('statFollowups');
      if (sf) {
        sf.textContent = '60:40';
        const sp = sf.nextElementSibling;
        if (sp) sp.textContent = '简历:岗位';
      }
    } else if (tplId === '5') {
      const tt = document.querySelector('.terminal-title');
      if (tt) tt.textContent = 'zsh — ~/interview-hub/micateam-rcf-ue5';
      const cmd = document.querySelector('.hero-command');
      if (cmd) {
        cmd.innerHTML =
          '<span class="prompt-sign">➜</span> <span class="command">./interview</span> --target micateam-rcf --ue5-level-ai --questions ' +
          totalQ;
      }
      const ht = document.getElementById('heroTitle');
      if (ht) ht.innerHTML = '散爆《逆向坍塌：F》UE5 关卡&amp;AI <span class="accent">100 题</span>与深度工程题解';
      const lead = document.querySelector('.hero-lead');
      if (lead) {
        lead.textContent =
          '60% 网易雷火《界外狂潮》简历项目极限深挖（Q1–Q60） + 40% 散爆 Rc:F 岗位需求与 UE5 客户端架构（Q61–Q100）。支持模块过滤、全文检索与 QUIZ 自测遮罩。';
      }
      const sf = document.getElementById('statFollowups');
      if (sf) {
        sf.textContent = '60:40';
        const sp = sf.nextElementSibling;
        if (sp) sp.textContent = 'RESUME:JD';
      }
      const sm = document.getElementById('statModules');
      if (sm) sm.textContent = String(totalMod);
    }
  }

  function mountGlobalTemplateSwitcher() {
    try {
      if (window.self !== window.top && window.top.location.pathname.endsWith('preview.html')) {
        return;
      }
    } catch (e) {}

    if (document.getElementById('iv-global-tpl-switcher')) return;

    const currentId = detectCurrentTemplateId();
    const currentTrack = getActiveTrack();
    const currentEdition = getActiveEdition();
    const currentGapEdition = getActiveGapEdition();
    const host = document.createElement('div');
    host.id = 'iv-global-tpl-switcher';
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: 'open' });
    const seenHint = localStorage.getItem('ai_iv_seen_switcher_v3') === '1';

    const badgeText =
      currentTrack === 'rcf'
        ? 'Rc:F'
        : currentTrack === 'ue107'
        ? 'UE107'
        : currentTrack === 'gameaipro'
        ? 'GameAI'
        : currentEdition === 'deep'
        ? '精讲'
        : '速背';
    const badgeBg =
      currentTrack === 'rcf'
        ? 'linear-gradient(135deg, #4f46e5, #7c3aed)'
        : currentTrack === 'ue107'
        ? 'linear-gradient(135deg, #ea580c, #f59e0b)'
        : currentTrack === 'gameaipro'
        ? 'linear-gradient(135deg, #0d9488, #2563eb)'
        : currentEdition === 'deep'
        ? 'linear-gradient(135deg, #059669, #10b981)'
        : 'linear-gradient(135deg, #d97706, #f59e0b)';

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
          border: 1px solid rgba(255, 255, 255, 0.22);
          border-right: none;
          background: rgba(15, 23, 42, 0.88);
          backdrop-filter: blur(16px) saturate(180%);
          -webkit-backdrop-filter: blur(16px) saturate(180%);
          color: #f8fafc;
          padding: 10px 9px 10px 11px;
          border-radius: 14px 0 0 14px;
          cursor: pointer;
          box-shadow: -4px 8px 24px rgba(0, 0, 0, 0.3);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 4px;
          transition: transform 0.2s ease, opacity 0.2s ease, background 0.2s ease;
          opacity: 0.92;
          user-select: none;
        }
        .trigger:hover, .trigger.open {
          opacity: 1;
          background: rgba(30, 41, 59, 0.97);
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
          background: ${badgeBg};
          color: #fff;
          border-radius: 99px;
          padding: 1.5px 5px;
          margin-top: 2px;
        }

        .backdrop {
          position: fixed;
          inset: 0;
          background: rgba(2, 6, 23, 0.48);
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
          width: min(356px, calc(100vw - 28px));
          max-height: calc(100vh - 32px);
          overflow-y: auto;
          background: rgba(15, 23, 42, 0.96);
          backdrop-filter: blur(24px) saturate(180%);
          -webkit-backdrop-filter: blur(24px) saturate(180%);
          border: 1px solid rgba(255, 255, 255, 0.15);
          border-radius: 20px;
          padding: 15px;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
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

        .track-list {
          display: flex;
          flex-direction: column;
          gap: 7px;
          margin-bottom: 11px;
        }
        .track-btn {
          appearance: none;
          width: 100%;
          border: 1px solid rgba(255, 255, 255, 0.12);
          background: rgba(255, 255, 255, 0.04);
          border-radius: 12px;
          padding: 9px 11px;
          color: #cbd5e1;
          text-align: left;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .track-btn:hover {
          background: rgba(255, 255, 255, 0.1);
          color: #fff;
        }
        .track-btn.active {
          background: rgba(99, 102, 241, 0.22);
          border-color: #818cf8;
          color: #fff;
          box-shadow: 0 0 0 1px rgba(129, 140, 248, 0.35) inset;
        }
        .track-top {
          font-size: 12.5px;
          font-weight: 700;
          margin-bottom: 3px;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .track-desc {
          font-size: 10.5px;
          color: #94a3b8;
          line-height: 1.38;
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
        <button class="trigger" id="trig" title="切换面试岗位题库与 5 套界面风格">
          <span class="trigger-icon">🗂️${seenHint ? '' : '<span class="pulse-dot" id="pdot"></span>'}</span>
          <span class="trigger-label">题库·风格</span>
          <span class="trigger-badge">${badgeText}</span>
        </button>
      </div>

      <div class="panel" id="panel" role="dialog" aria-label="切换面试题库与界面风格">
        <div class="panel-head">
          <div class="panel-title">
            <span>🗂️ 多岗位题库 &amp; 精读中心</span>
            <span class="m4-tag">四专题 · 5皮肤</span>
          </div>
          <button class="close-btn" id="closeBtn" aria-label="关闭">✕</button>
        </div>

        <div class="sec-label">🎯 切换面试岗位专题（刷题掌握进度各自独立）</div>
        <div class="track-list">
          ${TRACKS.map((tr) => {
            const isAct = tr.id === currentTrack;
            return `
              <button class="track-btn ${isAct ? 'active' : ''}" data-track="${tr.id}">
                <div class="track-top">
                  <span>${tr.icon} ${tr.name}</span>
                  <span>${isAct ? '当前 ✓' : '切换 →'}</span>
                </div>
                <div class="track-desc">${tr.desc}</div>
              </button>
            `;
          }).join('')}
        </div>

        ${
          currentTrack === 'rcf'
            ? `
              <button class="ch0-btn" id="ch0Btn">
                <span>📊 直达《散爆 Rc:F 岗位拆解 &amp; 简历匹配分析》</span>
                <span>阅读 →</span>
              </button>
            `
            : currentTrack === 'ue107'
            ? `
              <button class="ch0-btn" id="ch0Btn" style="margin-bottom:7px;">
                <span>📖 直达《原卷 3 处勘误 &amp; 八大模块导航》</span>
                <span>阅读 →</span>
              </button>
              <a class="ch0-btn" href="./ue-107/" style="text-decoration:none;border-color:rgba(251,191,36,0.55);background:rgba(245,158,11,0.14);color:#fde68a;">
                <span>⚡ 独立专属版（精读 / 速刷 / 自测）</span>
                <span>打开 ↗</span>
              </a>
            `
            : currentTrack === 'gameaipro'
            ? `
              <div class="sec-label">📚 Game AI Pro 总站展示版本（18章进度互通）</div>
              <div class="ed-grid">
                <button class="ed-btn ${currentGapEdition === 'concise' ? 'active' : ''}" data-gap-ed="concise">
                  <div class="ed-name"><span>⚡ 免精读速通版</span><span>${currentGapEdition === 'concise' ? '✓' : ''}</span></div>
                  <div class="ed-desc">每章3000字核心精粹 + 架构图 + 术语表</div>
                </button>
                <button class="ed-btn ${currentGapEdition === 'deep' ? 'active' : ''}" data-gap-ed="deep">
                  <div class="ed-name"><span>📖 1:1 完整双语版</span><span>${currentGapEdition === 'deep' ? '✓' : ''}</span></div>
                  <div class="ed-desc">含原书89张插图 + 102万字逐段中英对照</div>
                </button>
              </div>
              <button class="ch0-btn" id="ch0Btn" style="margin-bottom:7px;">
                <span>🗺️ 直达《四步通关精读路线总纲》</span>
                <span>阅读 →</span>
              </button>
              <a class="ch0-btn" href="./game-ai-pro/" style="text-decoration:none;border-color:rgba(45,212,191,0.6);background:rgba(13,148,136,0.18);color:#99f6e4;">
                <span>📖 独立沉浸双语阅读器（上下/双栏/纯中文）</span>
                <span>打开 ↗</span>
              </a>
            `
            : `
              <div class="sec-label">📚 AI 题库版本切换（20题进度互通）</div>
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
              ${
                currentEdition === 'deep'
                  ? `
                    <button class="ch0-btn" id="ch0Btn">
                      <span>🛠️ 直达《第 0 章：零基础 5 分钟底座扫盲》</span>
                      <span>阅读 →</span>
                    </button>
                  `
                  : ''
              }
            `
        }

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
        <div class="foot-tip">支持 <code>?track=rcf</code> / <code>?track=ue107</code> / <code>?track=gameaipro</code> / <code>?track=ai</code> 或 <a href="./game-ai-pro/" style="color:#5eead4;">/game-ai-pro/</a> 直达</div>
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
        try {
          localStorage.setItem('ai_iv_seen_switcher_v3', '1');
        } catch (e) {}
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
        openAndScrollToIntro();
      });
    }

    shadow.querySelectorAll('.track-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetTrack = btn.dataset.track;
        if (targetTrack === currentTrack) {
          setOpen(false);
          return;
        }
        switchTrack(targetTrack);
      });
    });

    shadow.querySelectorAll('.ed-btn[data-ed]').forEach((btn) => {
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

    shadow.querySelectorAll('.ed-btn[data-gap-ed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetEd = btn.dataset.gapEd;
        if (targetEd === currentGapEdition) {
          setOpen(false);
          return;
        }
        localStorage.setItem('ai_iv_edition_gap', targetEd);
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
      const searchStr = '?track=' + getActiveTrack() + (tpl.id === '1' ? '&tpl=1' : '');
      location.href = dir + destFile + searchStr + qHash;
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
        if (!backup) return resolve(false);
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
          warning: '风险防御',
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
    const modRegex = /^##\s+(模块[一二三四五六七八九十]+[^\n]*)/gm;
    const modMatches = [...bodyMd.matchAll(modRegex)];

    modMatches.forEach((m, i) => {
      const modTitle = m[1].trim();
      const modId = 'm' + (i + 1);
      const modShort = modTitle.split('：')[0];
      const modDesc = (modTitle.split('：')[1] || modTitle).replace(/（Q\d+\s*~\s*Q\d+）/, '').trim();
      const start = m.index + m[0].length;
      const end = i + 1 < modMatches.length ? modMatches[i + 1].index : bodyMd.length;
      const modContent = bodyMd.slice(start, end);

      const qRegex = /^###\s+第\s*(\d+)\s*[题章][：:]\s*([^\n]+)/gm;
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
          numPad: qNum < 100 ? String(qNum).padStart(2, '0') : String(qNum),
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
      track: getActiveTrack(),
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

  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href="#intro"]');
    if (a) {
      e.preventDefault();
      openAndScrollToIntro();
    }
  });

  function getMasteredStorageKey() {
    const t = getActiveTrack();
    if (t === 'rcf') return 'ai_iv_mastered_rcf';
    if (t === 'ue107') return 'ai_iv_mastered_ue107';
    if (t === 'gameaipro') return 'ai_iv_mastered_gameaipro';
    return 'ai_iv_mastered';
  }

  window.InterviewEngine = {
    getTrack: getActiveTrack,
    switchTrack,

    async init() {
      mountGlobalTemplateSwitcher();
      const activeTrack = getActiveTrack();

      loadCss(
        'https://cdnjs.cloudflare.com/ajax/libs/KaTeX/0.16.9/katex.min.css',
        'https://unpkg.com/katex@0.16.9/dist/katex.min.css'
      );

      const tasks = [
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
      ];

      if (activeTrack === 'rcf' && !window.INTERVIEW_MD_RCF) {
        tasks.push(loadScript('data-rcf.js?v=3', './data-rcf.js'));
      }
      if (activeTrack === 'ue107' && !window.INTERVIEW_MD_UE107) {
        tasks.push(loadScript('data-ue107.js?v=4', './data-ue107.js'));
      }
      if (activeTrack === 'gameaipro') {
        if (getActiveGapEdition() === 'deep') {
          if (!window.INTERVIEW_MD_GAMEAIPRO_DEEP) {
            tasks.push(loadScript('data-gameaipro-deep.js?v=5', './data-gameaipro-deep.js'));
          }
        } else {
          if (!window.INTERVIEW_MD_GAMEAIPRO_CONCISE) {
            tasks.push(loadScript('data-gameaipro-concise.js?v=5', './data-gameaipro-concise.js'));
          }
        }
      }

      await Promise.all(tasks);

      if (!cachedData) {
        let activeMd = '';
        if (activeTrack === 'rcf') {
          activeMd = window.INTERVIEW_MD_RCF || '';
        } else if (activeTrack === 'ue107') {
          activeMd = window.INTERVIEW_MD_UE107 || '';
        } else if (activeTrack === 'gameaipro') {
          activeMd =
            getActiveGapEdition() === 'deep' && window.INTERVIEW_MD_GAMEAIPRO_DEEP
              ? window.INTERVIEW_MD_GAMEAIPRO_DEEP
              : window.INTERVIEW_MD_GAMEAIPRO_CONCISE || '';
        } else {
          activeMd =
            getActiveEdition() === 'concise' && window.INTERVIEW_MD_CONCISE
              ? window.INTERVIEW_MD_CONCISE
              : window.INTERVIEW_MD_DEEP || window.INTERVIEW_MD || '';
        }
        cachedData = parseAll(activeMd);
      }

      setTimeout(() => {
        applyTrackBranding(cachedData);
        if (location.hash === '#intro') {
          openAndScrollToIntro();
        } else if (/^#q-\d+$/.test(location.hash)) {
          const target = document.querySelector(location.hash);
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 60);

      setTimeout(() => applyTrackBranding(cachedData), 260);

      return cachedData;
    },

    async renderMermaid(theme) {
      applyTrackBranding(cachedData);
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
        return JSON.parse(localStorage.getItem(getMasteredStorageKey()) || '{}');
      } catch (e) {
        return {};
      }
    },

    toggleMastered(num) {
      const m = this.getMastered();
      if (m[num]) delete m[num];
      else m[num] = true;
      try {
        localStorage.setItem(getMasteredStorageKey(), JSON.stringify(m));
      } catch (e) {}
      return !!m[num];
    }
  };
})();
