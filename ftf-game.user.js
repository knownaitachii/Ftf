// ==UserScript==
// @name         FTF GAME
// @namespace    http://tampermonkey.net/
// @version      8.2
// @description  Canvas cam text. One tiny-button panel: numbered presets, +, Next, End. Keyboard stays open. Presets saved in localStorage. Defaults prefilled with Omegle Game levels.
// @match        https://ftf.live/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';

  // ==========================================
  // PART 1: CANVAS CAM (identical to v4)
  // ==========================================
  const canvas = document.createElement('canvas');
  let canvasW = 640, canvasH = 480;
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d');

  let displayText = '';
  let textColor = '#ffffff';
  let realVideo = null;
  let realVideoW = 640, realVideoH = 480;
  let textCache = { text: '', w: 0, h: 0, size: 0, lines: [] };

  function updateCanvasSize() {
    if (realVideo && realVideo.videoWidth && realVideo.videoHeight) {
      if (realVideoW !== realVideo.videoWidth || realVideoH !== realVideo.videoHeight) {
        realVideoW = realVideo.videoWidth;
        realVideoH = realVideo.videoHeight;
        canvas.width = realVideoW;
        canvas.height = realVideoH;
        canvasW = realVideoW;
        canvasH = realVideoH;
      }
    }
  }

  function wrapText(ctx, text, maxWidth, fontSize) {
    ctx.font = `bold ${fontSize}px sans-serif`;
    const manualLines = text.split('\n');
    const lines = [];
    for (const manualLine of manualLines) {
      if (manualLine === '') { lines.push(''); continue; }
      const words = manualLine.split(' ');
      let current = '';
      for (const word of words) {
        const test = current ? current + ' ' + word : word;
        if (ctx.measureText(test).width > maxWidth && current) {
          lines.push(current);
          current = word;
        } else {
          current = test;
        }
      }
      if (current) lines.push(current);
    }
    return lines;
  }

  function updateTextCache(text, maxW, maxH) {
    if (textCache.text === text && textCache.w === maxW && textCache.h === maxH) return;

    const lines = text.split('\n').filter(l => l.trim());
    const charCount = text.replace(/\s/g, '').length;
    const lineCount = lines.length;

    let size = 72;
    if (charCount > 20 || lineCount > 2) size = 52;
    if (charCount > 50 || lineCount > 3) size = 38;
    if (charCount > 100 || lineCount > 5) size = 28;
    if (charCount > 180) size = 22;
    if (charCount > 300) size = 16;

    ctx.font = `bold ${size}px sans-serif`;
    let wrappedLines = wrapText(ctx, text, maxW - 60, size);
    let totalH = wrappedLines.length * (size * 1.3);

    while (totalH > maxH - 40 && size > 12) {
      size -= 2;
      ctx.font = `bold ${size}px sans-serif`;
      wrappedLines = wrapText(ctx, text, maxW - 60, size);
      totalH = wrappedLines.length * (size * 1.3);
    }

    textCache = { text, w: maxW, h: maxH, size, lines: wrappedLines };
  }

  function drawFrame() {
    updateCanvasSize();

    if (realVideo && realVideo.readyState >= 2) {
      ctx.save();
      ctx.translate(canvasW, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(realVideo, 0, 0, canvasW, canvasH);
      ctx.restore();
    } else {
      ctx.fillStyle = '#111';
      ctx.fillRect(0, 0, canvasW, canvasH);
    }

    if (displayText.trim()) {
      updateTextCache(displayText, canvasW, canvasH);
      const { size, lines } = textCache;
      const lineHeight = size * 1.3;

      ctx.save();
      ctx.translate(canvasW, 0);
      ctx.scale(-1, 1);
      ctx.font = `bold ${size}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const totalHeight = lines.length * lineHeight;
      const startY = canvasH / 2 - totalHeight / 2 + lineHeight / 2;

      lines.forEach((line, i) => {
        const y = startY + i * lineHeight;
        ctx.shadowColor = 'rgba(0,0,0,0.9)';
        ctx.shadowBlur = 6;
        ctx.lineWidth = Math.max(2, size / 8);
        ctx.strokeStyle = 'rgba(0,0,0,0.8)';
        ctx.strokeText(line, canvasW / 2, y);
        ctx.shadowBlur = 0;
        ctx.fillStyle = textColor;
        ctx.fillText(line, canvasW / 2, y);
      });

      ctx.restore();
    }

    requestAnimationFrame(drawFrame);
  }

  drawFrame();

  const canvasStream = canvas.captureStream(15);
  const _getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);

  navigator.mediaDevices.getUserMedia = async function (constraints) {
    const real = await _getUserMedia(constraints);
    if (!constraints || !constraints.video) return real;

    realVideo = document.createElement('video');
    realVideo.srcObject = real;
    realVideo.muted = true;
    realVideo.playsInline = true;
    realVideo.play().catch(() => {});
    realVideo.addEventListener('loadedmetadata', updateCanvasSize, { once: true });

    const canvasVideoTrack = canvasStream.getVideoTracks()[0];
    const audioTracks = real.getAudioTracks();
    return new MediaStream([canvasVideoTrack, ...audioTracks]);
  };

  // ==========================================
  // PART 2: NEXT + END LOGIC
  // ==========================================
  let isSkipping = false;

  function doSkip() {
    if (isSkipping) return;
    isSkipping = true;
    const nextEl = [...document.querySelectorAll('*')].find(el =>
      el.offsetParent && el.textContent.trim() === 'Next'
    );
    if (nextEl && !nextEl.disabled && !nextEl.hasAttribute('disabled')) {
      nextEl.click();
      setTimeout(() => { isSkipping = false; }, 1000);
    } else {
      isSkipping = false;
    }
  }

  // Exact target navigation layer lifted from older version code to fix End button
  function findStopButton() {
    const nextEl = [...document.querySelectorAll('*')].find(el => el.offsetParent && el.textContent.trim() === 'Next');
    if (!nextEl) return null;

    let row = nextEl.parentElement;
    for (let i = 0; i < 4; i++) {
      if (!row) break;
      const clickables = [...row.querySelectorAll('*')].filter(el =>
        el.offsetParent && el !== nextEl &&
        !el.textContent.includes('Next') &&
        !el.textContent.includes('Genders') &&
        (el.tagName === 'BUTTON' || getComputedStyle(el).cursor === 'pointer') &&
        el.children.length <= 2
      );
      if (clickables.length > 0) return clickables[0];
      row = row.parentElement;
    }
    return null;
  }

  function doEnd() {
    const stopBtn = findStopButton();
    if (stopBtn) {
      stopBtn.click();
    } else {
      const endEl = [...document.querySelectorAll('*')].find(el =>
        el.offsetParent && (
          el.textContent.trim() === 'End' ||
          el.textContent.trim() === 'Stop' ||
          el.textContent.trim() === 'Leave'
        )
      );
      if (endEl) { endEl.click(); return; }

      const nextEl = [...document.querySelectorAll('*')].find(el =>
        el.offsetParent && el.textContent.trim() === 'Next'
      );
      if (nextEl) nextEl.click();
    }
  }

  // ==========================================
  // PART 3: STABLE DRAG HELPER
  // ==========================================
  function makeDraggable(el, handle) {
    let ox = 0, oy = 0, startX = 0, startY = 0, dragging = false;

    function onDown(e) {
      if (e.target !== handle && !handle.contains(e.target)) return;
      const tag = e.target.tagName.toLowerCase();
      if (tag === 'button' || tag === 'input' || tag === 'textarea') return;

      dragging = true;
      const isTouch = e.type === 'touchstart';
      startX = isTouch ? e.touches[0].clientX : e.clientX;
      startY = isTouch ? e.touches[0].clientY : e.clientY;

      const rect = el.getBoundingClientRect();
      ox = rect.left;
      oy = rect.top;

      if (isTouch) {
        document.addEventListener('touchmove', onMove, { passive: false });
        document.addEventListener('touchend', onUp);
      } else {
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
      }
    }

    function onMove(e) {
      if (!dragging) return;
      e.preventDefault();
      const isTouch = e.type === 'touchmove';
      const cx = isTouch ? e.touches[0].clientX : e.clientX;
      const cy = isTouch ? e.touches[0].clientY : e.clientY;
      el.style.left = (ox + cx - startX) + 'px';
      el.style.top  = (oy + cy - startY) + 'px';
    }

    function onUp() {
      dragging = false;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onUp);
    }

    handle.addEventListener('mousedown', onDown);
    handle.addEventListener('touchstart', onDown, { passive: false });
  }

  // ==========================================
  // PART 4: UI
  // ==========================================
  const STORE_KEY = 'ftf-presets-v1';
  const BACKUP_KEY = 'ftf-presets-v1-backup';
  let presets = [];
  let activeIdx = -1;
  let editingIdx = -1;

  // Default presets (used when localStorage is empty)
  const DEFAULT_PRESETS = [
`🔥🔥 OMEGLE GAME 🔥🔥

Thumbs up if you want to play.`,

`Level 1

1. Blow a kiss (10 pts)
2. Stick tongue out (10 pts)
3. Stand up (10 pts)
4. Full spin of body (10 points)

You need 30 points to pass this level.`,

`Level 2

1. Lick and suck 2 fingers (20 pts)
2. Show belly button (20 pts)
3. Shake your ass (20 pts)
4. Pull shirt all the way up for 2 seconds (20 pts)
5. Type or say bra size (10 pts)

You need 70 points to pass this level.`,

`Level 3

1. Show underwear from the side (30 pts)
2. Show 1 bra-covered boob (30 pts)
3. Spread covered ass cheeks (30 pts)
4. Squeeze boobs (30 pts)

You need 120 points to pass this level.`,

`Level 4

1. Take off Bra (40 pts)
2. Take off socks (30 pts)
3. Pinch nipples (40 pts)
4. Rub clit through pants (40 pts)

You need 110 points to pass this level.`,

`Level 5

1. Flash boobs (50 pts)
2. Flash clit (50 pts)
3. Flash ass (50 pts)
4. Show bare feet (40 pts)

You need 140 points to pass this level.`,

`Level 6

1. Rub clothed clit in doggy style (50 pts)
2. Lower pants to knees (50 pts)
3. Rub clit with underwear (50 pts)
4. Spread naked ass (40 pts)

You need 140 points to pass this level.`,

`Level 7

1. Show boobs (50 points)
2. Squeeze and play with boobs (50 points)
3. Pinch nipples hard (50 points)
4. Get some porn ready (40 points)

You need 140 points to pass this level.`,

`Level 8

1. Close up of unclothed anus (50 points)
2. Close up of unclothed pussy (50 points)
3. Spread pussy on your back with legs pushed back (50 points)
4. Rub clit slowly (40 points)

You need 140 points to pass this level.`,

`Level 9

1. Put shirt over head (50 points)
2. Get in doggy style position (50 points)
3. Rub clit (50 points)
4. Put 1 finger inside (50 points)

You need 200 points to pass this level.`,

`Level 10

1. Start masturbating with clit, with porn or not (50 points)
2. EDGE (50 points)
3. Get in missionary position (50 points)
4. Take pre cum and start smearing on anus (50 points)

You need 200 points to pass this level.`,

`Level 11

1. Put 2 fingers in pussy (50 points)
2. Put toy of choice in pussy (50 points)
3. Start masturbating with toy only (50 points)
4. EDGE (50 points)

You need 200 points to pass this level.`,

`Level 12

1. Put 3 fingers in pussy (50 points)
2. Make pussy agape (50 points)
3. Cover anus with pre cum (50 points)
4. Lay sideways with one leg back (50 points)
5. Lick all 10 fingers clean (50 points)

You need 250 points to pass this level.`,

`Level 13

1. 1 finger in ass (50 points)
2. Toy in ass (50 points)
3. 2 fingers in ass (50 points)
4. Masturbate however you want but it has to be with anal too (50 points)
5. CUM (50 points)
6. Wedge yourself as hard as possible from the back (50 points)
7. Wedge yourself from the front and back (50 points)

You need 350 points to pass this level and end the game.`,

`Thank you for playing the game

<3

1. Did you have a good time?
2. Was your orgasm good?
3. Did you do anything that was new today?
4. Are you up for more another time?
5. Type your name, snapchat and Instagram username.

Thanks btw, it was really hot.
I will try to contact you as soon as possible for another session.`,

`Come on, please play!`,

`🔥🔥 OMEGLE GAME 🔥🔥

Thumbs up if you want to play.

Wanna play?`
  ];

  function loadPresets() {
    for (const k of [STORE_KEY, BACKUP_KEY]) {
      try {
        const v = JSON.parse(localStorage.getItem(k) || 'null');
        if (Array.isArray(v)) {
          presets = v.filter(t => typeof t === 'string' && t.trim());
          if (presets.length || k === BACKUP_KEY) return;
        }
      } catch (e) {}
    }
    // No saved presets found → use the built-in defaults and persist them
    if (presets.length === 0) {
      presets = DEFAULT_PRESETS.slice();
      savePresets();
    }
  }
  function savePresets() {
    const s = JSON.stringify(presets);
    try { localStorage.setItem(STORE_KEY, s); } catch (e) {}
    try { localStorage.setItem(BACKUP_KEY, s); } catch (e) {}
  }

  function isTyping(el) {
    return el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.isContentEditable);
  }

  function findReplacementField(ae) {
    const ours = document.getElementById('ftf-ui');
    const vis = [...document.querySelectorAll('textarea, input[type="text"], input:not([type]), [contenteditable="true"]')]
      .filter(el => el.offsetParent && !(ours && ours.contains(el)) && !el.disabled && !el.readOnly);
    if (!vis.length) return null;
    const same = vis.find(el =>
      el.tagName === ae.tagName &&
      ((ae.id && el.id === ae.id) ||
       (ae.name && el.name === ae.name) ||
       (ae.placeholder && el.placeholder === ae.placeholder)));
    return same || vis[vis.length - 1];
  }

  // Run an action and keep the keyboard / focused field exactly as it was
  function keepFocus(fn) {
    const ae = document.activeElement;
    const typing = isTyping(ae);
    let guardOn = typing;

    const refocus = () => {
      if (!guardOn) return;
      let target = ae;
      if (!document.contains(ae)) target = findReplacementField(ae);
      if (target && document.activeElement !== target) {
        try { target.focus({ preventScroll: true }); } catch (e) {}
      }
    };

    // If the page blurs the field during the action, put focus back immediately
    const onOut = e => {
      if (!guardOn || e.target !== ae || e.relatedTarget) return;
      Promise.resolve().then(refocus);
    };
    if (typing) document.addEventListener('focusout', onOut, true);

    fn();

    if (!typing) return;
    [0, 30, 80, 150, 300, 600, 1000].forEach(ms => setTimeout(refocus, ms));
    setTimeout(() => {
      guardOn = false;
      document.removeEventListener('focusout', onOut, true);
    }, 1100);
  }

  function bindBtn(el, cb) {
    if (!el) return;
    el.addEventListener('mousedown',  e => { e.preventDefault(); keepFocus(() => cb(e, el)); });
    el.addEventListener('touchstart', e => { e.preventDefault(); keepFocus(() => cb(e, el)); }, { passive: false });
  }

  // tap = onTap, long-press (600ms) = onHold
  function bindPress(el, onTap, onHold) {
    let timer = null;
    el.addEventListener('pointerdown', e => {
      e.preventDefault();
      timer = setTimeout(() => { timer = null; keepFocus(onHold); }, 600);
    });
    const end = e => {
      if (!timer) return;
      clearTimeout(timer);
      timer = null;
      if (e.type === 'pointerup') keepFocus(onTap);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointerleave', end);
    el.addEventListener('pointercancel', end);
  }

  function buildUI() {
    if (document.getElementById('ftf-ui')) return;

    const ui = document.createElement('div');
    ui.id = 'ftf-ui';
    ui.style.cssText = `
      position: fixed; bottom: 70px; left: 2vw; z-index: 2147483647;
      background: rgba(12,13,22,0.95); border: 1px solid #2a2a40;
      border-radius: 10px; font-family: sans-serif;
      box-shadow: 0 4px 24px rgba(0,0,0,0.8);
      width: 94vw; max-width: 420px; overflow: hidden; user-select: none;
    `;
    ui.innerHTML = `
      <div id="ftf-drag" style="width:100%;height:12px;cursor:grab;background:rgba(249,168,212,0.06);border-bottom:1px solid #1e1e30;display:flex;align-items:center;justify-content:center;">
        <div style="width:30px;height:3px;border-radius:2px;background:#3a3a5a;"></div>
      </div>
      <div style="display:flex;gap:6px;padding:6px;align-items:flex-start;">
        <div id="ftf-list" style="flex:1;display:flex;flex-wrap:wrap;gap:4px;align-items:center;"></div>
        <div id="ftf-actions" style="display:flex;gap:4px;flex-shrink:0;"></div>
      </div>
      <div id="ftf-composer" style="display:none;gap:5px;padding:0 6px 6px 6px;align-items:stretch;">
        <textarea id="ftf-msg" rows="2" placeholder="Type text, press Save..." style="flex:1;box-sizing:border-box;background:#080910;color:#fff;border:1px solid #2a2a3a;border-radius:6px;padding:5px 6px;font-size:13px;resize:none;outline:none;line-height:1.3;"></textarea>
        <div style="display:flex;flex-direction:column;gap:4px;width:44px;">
          <button id="ftf-save" style="flex:1;font-size:11px;font-weight:bold;background:#1e2e50;color:#7ab8ff;border:1px solid #2a4070;border-radius:5px;cursor:pointer;">Save</button>
          <button id="ftf-del" style="display:none;flex:1;font-size:11px;font-weight:bold;background:#3a1a1a;color:#ff6b6b;border:1px solid #5a2a2a;border-radius:5px;cursor:pointer;">Del</button>
        </div>
      </div>
    `;
    document.body.appendChild(ui);

    const r = ui.getBoundingClientRect();
    ui.style.bottom = 'auto';
    ui.style.left = r.left + 'px';
    ui.style.top = r.top + 'px';

    // Stop the panel from stealing focus (keyboard stays up); textarea itself stays tappable
    const guard = e => { if (e.target.tagName !== 'TEXTAREA') e.preventDefault(); };
    ui.addEventListener('mousedown', guard);
    ui.addEventListener('touchstart', guard, { passive: false });

    const list = ui.querySelector('#ftf-list');
    const actions = ui.querySelector('#ftf-actions');
    const composer = ui.querySelector('#ftf-composer');
    const textarea = ui.querySelector('#ftf-msg');
    const delBtn = ui.querySelector('#ftf-del');

    const SZ = 'width:26px;height:26px;padding:0;font-size:11px;font-weight:bold;border-radius:5px;cursor:pointer;line-height:1;touch-action:none;';

    function closeComposer() {
      composer.style.display = 'none';
      editingIdx = -1;
      textarea.value = '';
      delBtn.style.display = 'none';
    }

    function openComposer(idx) {
      editingIdx = idx;
      textarea.value = idx >= 0 ? presets[idx] : '';
      delBtn.style.display = idx >= 0 ? 'block' : 'none';
      composer.style.display = 'flex';
    }

    function render() {
      list.innerHTML = '';
      presets.forEach((t, i) => {
        const b = document.createElement('button');
        b.textContent = String(i);   // 0-based: intro = 0, Level 1 = 1, ...
        b.style.cssText = SZ + (i === activeIdx
          ? 'background:#f9a8d4;color:#111;border:1px solid #f9a8d4;'
          : 'background:#1e2438;color:#f9a8d4;border:1px solid #3a3a5a;');
        bindPress(b,
          () => {
            if (activeIdx === i) { activeIdx = -1; displayText = ''; }
            else { activeIdx = i; displayText = presets[i]; }
            render();
          },
          () => { openComposer(i); render(); }   // long-press = edit / delete
        );
        list.appendChild(b);
      });

      const add = document.createElement('button');
      add.textContent = composer.style.display === 'none' ? '+' : '–';
      add.style.cssText = SZ + 'background:#1e2e50;color:#7ab8ff;border:1px solid #2a4070;';
      bindBtn(add, () => {
        if (composer.style.display === 'none') openComposer(-1); else closeComposer();
        render();
      });
      list.appendChild(add);
    }

    // Next + End at far right
    const nextB = document.createElement('button');
    nextB.textContent = '⏭';
    nextB.style.cssText = SZ + 'background:#1a1a40;color:#a0a8ff;border:1px solid #3a3aaa;';
    bindBtn(nextB, () => { doSkip(); });

    const endB = document.createElement('button');
    endB.textContent = '■';
    endB.style.cssText = SZ + 'background:#4a1a1a;color:#ff8080;border:1px solid #7a2a2a;';
    bindBtn(endB, () => { doEnd(); });

    actions.appendChild(nextB);
    actions.appendChild(endB);

    bindBtn(ui.querySelector('#ftf-save'), () => {
      const t = textarea.value.trim();
      if (!t) return;
      if (editingIdx >= 0) {
        presets[editingIdx] = t;
        if (activeIdx === editingIdx) displayText = t;
      } else {
        presets.push(t);
      }
      savePresets();
      closeComposer();
      render();
    });

    bindBtn(delBtn, () => {
      if (editingIdx < 0) return;
      presets.splice(editingIdx, 1);
      if (activeIdx === editingIdx) { activeIdx = -1; displayText = ''; }
      else if (activeIdx > editingIdx) activeIdx--;
      savePresets();
      closeComposer();
      render();
    });

    makeDraggable(ui, ui.querySelector('#ftf-drag'));

    loadPresets();
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', buildUI);
  } else {
    buildUI();
  }

})();
