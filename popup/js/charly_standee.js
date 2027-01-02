/* Authentic 24fps 2D cel-animated Charly renderer using CHARLY_ANIM sheets.
 * Strictly preserves Charly's hand-drawn proportions (never stretches/squishes). */
'use strict';

class CharlyStandee {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sheets = [];
    this.neutralImg = null;
    this.action = 'sit';
    this.frameIdx = 0;
    this.elapsed = 0;
    this.holdSleep = false;
    this.running = false;
    this.lastTs = 0;
    this._raf = null;

    if (typeof CHARLY_ANIM !== 'undefined') {
      this.neutralImg = new Image();
      this.neutralImg.src = CHARLY_ANIM.neutral;
      this.neutralImg.onload = () => this.drawFrame();
      this.sheets = CHARLY_ANIM.sheets.map((src) => {
        const im = new Image();
        im.src = src;
        return im;
      });
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTs = performance.now();
    const tick = (ts) => {
      if (!this.running) return;
      const dt = Math.min(100, ts - this.lastTs);
      this.lastTs = ts;
      this.update(dt);
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
  }

  play(actionName, options = {}) {
    if (typeof CHARLY_ANIM === 'undefined' || !CHARLY_ANIM.a[actionName]) return;
    this.action = actionName;
    this.frameIdx = 0;
    this.elapsed = 0;
    this.holdSleep = !!options.holdSleep;
  }

  update(dt) {
    if (typeof CHARLY_ANIM === 'undefined') return;
    const act = CHARLY_ANIM.a[this.action];
    if (!act || !act.f.length) return;
    const frameDur = (act.ms && act.ms[this.frameIdx]) ? act.ms[this.frameIdx] : (1000 / 24);
    this.elapsed += dt;
    if (this.elapsed >= frameDur) {
      this.elapsed -= frameDur;
      this.frameIdx++;
      if (this.action === 'sleep' && this.holdSleep && act.hold) {
        if (this.frameIdx > act.hold[1]) this.frameIdx = act.hold[0];
      } else if (this.frameIdx >= act.f.length) {
        if (this.action === 'sit') {
          this.frameIdx = 0;
        } else {
          this.action = this.holdSleep ? 'sleep' : 'sit';
          this.frameIdx = this.holdSleep && CHARLY_ANIM.a.sleep.hold ? CHARLY_ANIM.a.sleep.hold[0] : 0;
        }
      }
      this.drawFrame();
    }
  }

  drawFrame() {
    const c = this.canvas;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, c.width, c.height);
    if (typeof CHARLY_ANIM === 'undefined') return;

    const act = CHARLY_ANIM.a[this.action];
    const drawIdx = act && act.f[this.frameIdx] !== undefined ? act.f[this.frameIdx] : 0;
    const d = CHARLY_ANIM.d[drawIdx];
    const sx = c.width / CHARLY_ANIM.w;
    const sy = c.height / CHARLY_ANIM.h;

    if (d) {
      const sheet = this.sheets[d[0]];
      if (sheet && sheet.complete && sheet.naturalWidth > 0) {
        ctx.drawImage(sheet, d[1], d[2], d[3], d[4], d[5] * sx, d[6] * sy, d[3] * sx, d[4] * sy);
        return;
      }
    }
    if (this.neutralImg && this.neutralImg.complete && this.neutralImg.naturalWidth > 0) {
      ctx.drawImage(this.neutralImg, 0, 0, c.width, c.height);
    }
  }
}
