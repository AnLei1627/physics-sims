/* 學測電磁感應共用：電磁色碼、⊗⊙ 記號、網址參數、SimBridge（給 TutorBoard 嵌入用）。
 *
 * 色碼（整個單元固定，跟原本的互動 Canvas 一樣）：
 *   bo 原磁場 B原（藍）  bi 感應磁場 B感（琥珀）  ii 感應電流 I（綠）
 *   fm 磁力／阻力（紅）  fe 外力／電場（紫）
 *
 * SimBridge：每頁呼叫 EMUI.Bridge.register({ canvas, getState, setState, describe })。
 *   - 同源的父頁（例如 TutorBoard 的 iframe）可以直接用 iframe.contentWindow.SimBridge
 *   - 或用 postMessage：{ type: 'sim:get' | 'sim:set' | 'sim:snapshot' | 'sim:describe', id, state? }
 *     回覆 { type: 'sim:reply', id, ok, result }；頁面狀態變了會主動送 { type: 'sim:state', sim, state }
 *   - 狀態只放參數（題組、模式、時間），不放每一格的物理量：每台裝置自己算。
 */
(function (global) {
  'use strict';

  const EM = {
    light: { bo: '#2563eb', bi: '#d97706', ii: '#059669', fm: '#e11d48', fe: '#7c3aed', tint: 'rgba(37,99,235,0.07)', wire: '#64748b', wire2: '#94a3b8' },
    dark: { bo: '#60a5fa', bi: '#fbbf24', ii: '#34d399', fm: '#fb7185', fe: '#a78bfa', tint: 'rgba(96,165,250,0.10)', wire: '#94a3b8', wire2: '#64748b' },
  };

  function colors() { return EM[global.SimUI.themeName()]; }

  /** ⊗（入紙面，type='in'）或 ⊙（出紙面，type='out'）。P 是 SimUI.pen() 的回傳值，r 是 CSS px（不乘 u） */
  function fieldMark(P, x, y, type, r, color, alpha) {
    const ctx = P.ctx;
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(1, 1.5 * P.u);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    if (type === 'in') {
      const k = r * 0.56;
      ctx.beginPath();
      ctx.moveTo(x - k, y - k); ctx.lineTo(x + k, y + k);
      ctx.moveTo(x + k, y - k); ctx.lineTo(x - k, y + k);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** 沿著方向 ang（弧度，canvas 座標）畫一個小三角形箭頭，用來表示電流在導線上流動 */
  function chevron(P, x, y, ang, size, color) {
    const ctx = P.ctx;
    const s = size * P.u;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(s, 0); ctx.lineTo(-0.8 * s, -0.75 * s); ctx.lineTo(-0.8 * s, 0.75 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /** 條形磁鐵：(x, y) 是中心，down=true 表示 N 極朝下 */
  function magnet(P, x, y, w, h, nDown, pal) {
    const top = nDown ? 'S' : 'N';
    const bot = nDown ? 'N' : 'S';
    const cN = '#dc2626', cS = '#64748b';
    P.ctx.fillStyle = top === 'N' ? cN : cS;
    P.ctx.fillRect(x - w / 2, y - h / 2, w, h / 2);
    P.ctx.fillStyle = bot === 'N' ? cN : cS;
    P.ctx.fillRect(x - w / 2, y, w, h / 2);
    P.text(x, y - h / 4, top, { size: 12, weight: 700, color: '#ffffff', align: 'center', halo: false });
    P.text(x, y + h / 4, bot, { size: 12, weight: 700, color: '#ffffff', align: 'center', halo: false });
    P.roundRect(x - w / 2, y - h / 2, w, h, 2, { color: pal.panelLine, width: 1 });
  }

  // ---------- 網址參數：#p=題組&k=v ----------
  function readHash() {
    const out = {};
    new URLSearchParams(location.hash.slice(1)).forEach((v, k) => { out[k] = v; });
    return out;
  }
  function writeHash(obj) {
    const q = new URLSearchParams();
    Object.keys(obj).forEach((k) => { if (obj[k] != null && obj[k] !== '') q.set(k, obj[k]); });
    const s = q.toString();
    try { history.replaceState(null, '', s ? '#' + s : location.pathname + location.search); } catch (e) { /* file:// 等 */ }
  }

  // ---------- SimBridge ----------
  let impl = null;
  let notifyTimer = 0;
  const Bridge = {
    version: 1,
    register(o) {
      impl = o;
      global.SimBridge = Bridge;
    },
    get id() { return impl ? impl.id : null; },
    getState() { return impl ? impl.getState() : null; },
    setState(s) { if (impl && s) impl.setState(s); },
    describe() { return impl && impl.describe ? impl.describe() : document.title; },
    /** 目前畫面的 PNG（data URL）。畫布本身已經是不透明背景 */
    snapshot() { return impl && impl.canvas ? impl.canvas.toDataURL('image/png') : null; },
    /** 頁面狀態變了就呼叫（會合併成最多每 150ms 一次通知父頁） */
    changed() {
      if (!impl || global.parent === global) return;
      clearTimeout(notifyTimer);
      notifyTimer = setTimeout(() => {
        try { global.parent.postMessage({ type: 'sim:state', sim: impl.id, state: impl.getState() }, location.origin); } catch (e) { /* 不同源就算了 */ }
      }, 150);
    },
  };

  global.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || typeof e.data.type !== 'string' || !e.source) return;
    const d = e.data;
    let result, ok = true;
    try {
      if (d.type === 'sim:get') result = Bridge.getState();
      else if (d.type === 'sim:set') { Bridge.setState(d.state); result = Bridge.getState(); }
      else if (d.type === 'sim:snapshot') result = Bridge.snapshot();
      else if (d.type === 'sim:describe') result = Bridge.describe();
      else return;
    } catch (err) { ok = false; result = String(err); }
    e.source.postMessage({ type: 'sim:reply', id: d.id, ok: ok, result: result }, e.origin);
  });

  /** 側欄文字預設收起來：老師在旁邊講，畫面只留控制項和「此刻」。
   *  「重點／口訣」整段收成一行，點了才展開；「色碼」留色點，說明文字收起來。 */
  function foldPanelText() {
    document.querySelectorAll('.panel section.sec').forEach((sec) => {
      const h = sec.querySelector('h3');
      if (!h) return;
      const title = h.textContent.trim();
      const whole = /^(重點|秒殺口訣)/.test(title) && !sec.querySelector('input, select, button');   // 有控制項的段落不收
      if (!whole && title !== '色碼') return;
      const move = Array.from(sec.children).filter((el) => el !== h && (whole || !el.classList.contains('legend')));
      if (!move.length) return;
      const d = document.createElement('details');
      d.className = 'fold';
      const sum = document.createElement('summary');
      sum.textContent = whole ? title : '記號說明';
      d.appendChild(sum);
      move.forEach((el) => d.appendChild(el));
      sec.appendChild(d);
      if (whole) h.remove();
    });
  }
  foldPanelText();

  /** 共用的快捷鍵：P 收參數、T 換主題；其餘交給各頁 */
  function wireCommonKeys(onTheme) {
    global.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key === 'p' || e.key === 'P') { const b = document.getElementById('btnPanel'); if (b) b.click(); }
      else if (e.key === 't' || e.key === 'T') { global.SimUI.cycleTheme(); if (onTheme) onTheme(); }
    });
    const mq = matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', () => { if (!document.documentElement.getAttribute('data-theme') && onTheme) onTheme(); });
  }

  /** seg 按鈕組：[data-v] 的按鈕，點了呼叫 onPick(value)；回傳 set(value) 用來同步外觀 */
  function bindSeg(id, onPick) {
    const el = document.getElementById(id);
    function set(v) {
      el.querySelectorAll('button[data-v]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(v))));
    }
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      set(b.dataset.v);
      onPick(b.dataset.v);
    });
    return set;
  }

  global.EMUI = {
    EM: EM,
    colors: colors,
    fieldMark: fieldMark,
    chevron: chevron,
    magnet: magnet,
    readHash: readHash,
    writeHash: writeHash,
    Bridge: Bridge,
    wireCommonKeys: wireCommonKeys,
    bindSeg: bindSeg,
  };
})(window);
