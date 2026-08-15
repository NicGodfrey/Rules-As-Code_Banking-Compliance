/* Eldoria 99 · 九十九境 —— entities/enemies.js（Agent 9 所有）
 * 注册 G.factories['w','f','j','s','g']：步行怪/飞行怪/跳跃怪/炮塔怪/守卫者，以及炮塔子弹。
 * 所有敌人 z=5，G.sprites.draw 绘制；与玩家的踩踏/伤害判定统一在各敌人 update 内完成（子弹只伤害）。
 */
(function () {
  'use strict';

  var T = G.CONST.TILE;

  /* ---------- 公共工具 ---------- */

  function alivePlayer() {
    var p = G.core ? G.core.player : null;
    return (p && p.alive !== false) ? p : null;
  }

  function overlaps(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x &&
           a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function centerX(e) { return e.x + e.w / 2; }
  function centerY(e) { return e.y + e.h / 2; }

  function sfx(name) { if (G.audio && G.audio.sfx) G.audio.sfx(name); }

  // 掉出地图下沿即消亡（G.level.h 为行数；>200 时视作像素高度兜底）
  function fellOut(e) {
    var lv = G.level;
    if (!lv) return false;
    var hpx = lv.h > 200 ? lv.h : lv.h * T;
    return e.y > hpx + 96;
  }

  // 敌人死亡：金色粒子爆开 + 标记移除
  function die(e) {
    e.alive = false;
    if (G.fx && G.fx.burst) G.fx.burst(centerX(e), centerY(e), '#f0c040', 14);
  }

  /* 统一玩家交互：玩家 vy>0 且脚底 < 敌人 y+10（从上方压下）→ 踩踏；
   * 否则接触伤害 player.hurt(1)（玩家无敌期由 hurt 内部处理）。 */
  function touchPlayer(e) {
    var p = alivePlayer();
    if (!p || !overlaps(e, p)) return;
    if (p.vy > 0 && p.y + p.h < e.y + 10) {
      var hit = e.stomp();                       // 守卫者免疫期内返回 false
      if (typeof p.bounce === 'function') p.bounce();
      if (hit) sfx('stomp');
    } else if (typeof p.hurt === 'function') {
      p.hurt(1);
    }
  }

  // 脚前下方探测：前方悬空（瓦片非实心）返回 true
  function ledgeAhead(e) {
    var ax = e.dir > 0 ? e.x + e.w + 2 : e.x - 2;
    return !G.physics.solidAt(ax, e.y + e.h + 6);
  }

  // 受击闪白：精灵先画入离屏，source-atop 罩白后再贴回主画布（只染精灵像素）
  var flashCv = null, flashCx = null;
  function drawWhite(ctx, name, x, y, opts) {
    if (!flashCv) {
      flashCv = document.createElement('canvas');
      flashCv.width = 128; flashCv.height = 128;
      flashCx = flashCv.getContext('2d');
    }
    flashCx.imageSmoothingEnabled = false;
    flashCx.clearRect(0, 0, 128, 128);
    G.sprites.draw(flashCx, name, 32, 32, opts);
    flashCx.globalCompositeOperation = 'source-atop';
    flashCx.fillStyle = 'rgba(255,255,255,0.85)';
    flashCx.fillRect(0, 0, 128, 128);
    flashCx.globalCompositeOperation = 'source-over';
    ctx.drawImage(flashCv, Math.round(x) - 32, Math.round(y) - 32);
  }

  /* ---------- 炮塔子弹 10×10（发射时定向，直线飞行） ---------- */

  function spawnBullet(cx, cy, dx, dy) {
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var b = {
      type: 'bullet',
      x: cx - 5, y: cy - 5, w: 10, h: 10,
      vx: (dx / len) * 240, vy: (dy / len) * 240,
      z: 5, alive: true, noGravity: true, life: 4,
      update: function (dt) {
        this.life -= dt;
        if (this.life <= 0) { this.alive = false; return; }
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        var mx = this.x + this.w / 2, my = this.y + this.h / 2;
        if (G.physics.solidAt(mx, my)) {
          this.alive = false;
          if (G.fx && G.fx.burst) G.fx.burst(mx, my, '#f0a050', 4);
          return;
        }
        var p = alivePlayer();
        if (p && overlaps(this, p)) {
          if (typeof p.hurt === 'function') p.hurt(1);
          this.alive = false;
        }
      },
      draw: function (ctx, cam) {
        G.sprites.draw(ctx, 'bullet',
          Math.round(this.x - cam.x), Math.round(this.y - cam.y), { frame: 0 });
      },
    };
    G.core.add(b);
    return b;
  }

  /* ---------- 'w' 步行怪 28×24：速度 60 沿地面巡逻，撞墙/临崖折返 ---------- */

  G.factories['w'] = function (col, row) {
    var e = {
      type: 'walker', enemy: true,
      x: col * T + 2, y: row * T + 8, w: 28, h: 24,
      vx: 0, vy: 0, z: 5, alive: true,
      dir: -1, onGround: false, hitWall: false, animT: Math.random(),
      stomp: function () { die(this); return true; },
      update: function (dt) {
        this.animT += dt;
        this.vx = this.dir * 60;
        G.physics.moveEntity(this, dt);
        if (this.hitWall) this.dir = -this.dir;
        else if (this.onGround && ledgeAhead(this)) this.dir = -this.dir;
        touchPlayer(this);
        if (fellOut(this)) this.alive = false;
      },
      draw: function (ctx, cam) {
        G.sprites.draw(ctx, 'walker',
          Math.round(this.x - cam.x), Math.round(this.y - cam.y),
          { flip: this.dir < 0, frame: ((this.animT * 6) | 0) % 2 });
      },
    };
    G.core.add(e);
    return e;
  };

  /* ---------- 'f' 飞行怪 26×22：出生点 ±4 瓦片横巡 + 正弦悬浮 ---------- */

  G.factories['f'] = function (col, row) {
    var x0 = col * T + 3, y0 = row * T + 5;
    var e = {
      type: 'flyer', enemy: true,
      x: x0, y: y0, w: 26, h: 22,
      vx: -60, vy: 0, z: 5, alive: true, noGravity: true,
      dir: -1, baseY: y0, minX: x0 - 4 * T, maxX: x0 + 4 * T, t: 0,
      stomp: function () { die(this); return true; },
      update: function (dt) {
        this.t += dt;
        this.x += this.vx * dt;
        if (this.x <= this.minX) { this.x = this.minX; this.vx = 60; }
        else if (this.x >= this.maxX) { this.x = this.maxX; this.vx = -60; }
        else {
          // 巡逻带内若前方是实心墙也提前折返，避免视觉穿墙
          var fx = this.vx > 0 ? this.x + this.w + 2 : this.x - 2;
          if (G.physics.solidAt(fx, this.y + this.h / 2)) this.vx = -this.vx;
        }
        this.dir = this.vx < 0 ? -1 : 1;
        this.y = this.baseY + Math.sin(this.t * 2.2) * 16;
        touchPlayer(this);
      },
      draw: function (ctx, cam) {
        G.sprites.draw(ctx, 'flyer',
          Math.round(this.x - cam.x), Math.round(this.y - cam.y),
          { flip: this.dir < 0, frame: ((this.t * 8) | 0) % 2 });
      },
    };
    G.core.add(e);
    return e;
  };

  /* ---------- 'j' 跳跃怪 26×26：怠速小跳；玩家近 8 瓦片时朝其大跳 ---------- */

  G.factories['j'] = function (col, row) {
    var e = {
      type: 'jumper', enemy: true,
      x: col * T + 3, y: row * T + 6, w: 26, h: 26,
      vx: 0, vy: 0, z: 5, alive: true,
      dir: -1, onGround: false, hitWall: false,
      animT: Math.random(), hopT: -Math.random() * 0.5,  // 出生轻微错峰
      stomp: function () { die(this); return true; },
      update: function (dt) {
        this.animT += dt;
        if (this.onGround) {
          this.hopT += dt;                     // 间隔只在落地时累计
          if (this.hopT >= 1.2) {
            this.hopT = 0;
            var p = alivePlayer();
            var dx = p ? centerX(p) - centerX(this) : 0;
            if (p && Math.abs(dx) < 8 * T) {   // 朝玩家大跳
              this.dir = dx < 0 ? -1 : 1;
              this.vy = -620;
              this.vx = this.dir * 150;
            } else {
              this.vy = -320;                  // 原地小跳
            }
          }
        }
        G.physics.moveEntity(this, dt);
        if (this.hitWall) this.vx = 0;
        if (this.onGround && this.vy >= 0) this.vx = 0;  // 落地停止滑行
        touchPlayer(this);
        if (fellOut(this)) this.alive = false;
      },
      draw: function (ctx, cam) {
        var f = this.onGround ? ((this.animT * 3) | 0) % 2 : 1;  // 空中用伸展帧
        G.sprites.draw(ctx, 'jumper',
          Math.round(this.x - cam.x), Math.round(this.y - cam.y),
          { flip: this.dir < 0, frame: f });
      },
    };
    G.core.add(e);
    return e;
  };

  /* ---------- 's' 炮塔怪 28×28：固定；玩家 <12 瓦片内每 2s 发弹 ---------- */

  G.factories['s'] = function (col, row) {
    var e = {
      type: 'shooter', enemy: true,
      x: col * T + 2, y: row * T + 4, w: 28, h: 28,
      vx: 0, vy: 0, z: 5, alive: true, noGravity: true,
      dir: -1, animT: Math.random(), shootT: 1.2,   // 出生宽限，避免开屏冷枪
      stomp: function () { die(this); return true; },
      update: function (dt) {
        this.animT += dt;
        if (this.shootT > 0) this.shootT -= dt;
        var p = alivePlayer();
        if (p) {
          var dx = centerX(p) - centerX(this);
          var dy = centerY(p) - centerY(this);
          this.dir = dx < 0 ? -1 : 1;
          var R = 12 * T;
          if (this.shootT <= 0 && dx * dx + dy * dy < R * R) {
            this.shootT = 2;
            spawnBullet(centerX(this), centerY(this), dx, dy);
            sfx('shoot');
          }
        }
        touchPlayer(this);
      },
      draw: function (ctx, cam) {
        G.sprites.draw(ctx, 'shooter',
          Math.round(this.x - cam.x), Math.round(this.y - cam.y),
          { flip: this.dir < 0, frame: ((this.animT * 2) | 0) % 2 });
      },
    };
    G.core.add(e);
    return e;
  };

  /* ---------- 'g' 守卫者小BOSS 60×56（绘制 64×64）：hp=3，巡逻 + 蓄力冲锋 ---------- */

  G.factories['g'] = function (col, row) {
    var e = {
      type: 'guardian', enemy: true,
      // 以出生字符所在瓦片为脚点：水平居中、底部对齐瓦片下沿
      x: col * T + T / 2 - 30, y: row * T + T - 56, w: 60, h: 56,
      vx: 0, vy: 0, z: 5, alive: true,
      dir: -1, onGround: false, hitWall: false,
      hp: 3, state: 'patrol', stT: 0, chargeCD: 0,
      stompImmune: 0, flashT: 0, animT: Math.random(),
      stomp: function () {
        if (this.stompImmune > 0) return false;  // 0.6s 内免疫再次踩踏
        this.hp -= 1;
        this.stompImmune = 0.6;
        this.flashT = 0.6;
        if (this.hp <= 0) {
          die(this);
          if (G.renderer && G.renderer.shake) G.renderer.shake(5);
        } else if (G.fx && G.fx.burst) {
          G.fx.burst(centerX(this), this.y + 6, '#ffffff', 8);
        }
        return true;
      },
      update: function (dt) {
        this.animT += dt;
        if (this.stompImmune > 0) this.stompImmune -= dt;
        if (this.flashT > 0) this.flashT -= dt;
        if (this.chargeCD > 0) this.chargeCD -= dt;

        var p = alivePlayer();
        if (this.state === 'patrol') {
          this.vx = this.dir * 40;
          if (p && this.chargeCD <= 0) {
            var dx = centerX(p) - centerX(this);
            var dy = centerY(p) - centerY(this);
            if (Math.abs(dx) < 6 * T && Math.abs(dy) < 2 * T) {
              this.state = 'windup';           // 蓄力 0.4s，方向此刻锁定
              this.stT = 0.4;
              this.dir = dx < 0 ? -1 : 1;
              this.vx = 0;
            }
          }
        } else if (this.state === 'windup') {
          this.vx = 0;
          this.stT -= dt;
          if (this.stT <= 0) { this.state = 'charge'; this.stT = 0.8; }
        } else if (this.state === 'charge') {
          this.vx = this.dir * 230;
          this.stT -= dt;
          if (this.stT <= 0) { this.state = 'patrol'; this.chargeCD = 1.2; }
        }

        G.physics.moveEntity(this, dt);
        if (this.hitWall) this.dir = -this.dir;  // 巡逻与冲锋撞墙均折返
        else if (this.state === 'patrol' && this.onGround && ledgeAhead(this)) this.dir = -this.dir;

        touchPlayer(this);
        if (fellOut(this)) this.alive = false;
      },
      draw: function (ctx, cam) {
        // 64×64 绘制：相对 60×56 碰撞体水平居中、底部对齐
        var sx = Math.round(this.x - cam.x) - 2;
        var sy = Math.round(this.y - cam.y) - 8;
        if (this.state === 'windup') sx += Math.round(Math.sin(this.animT * 55) * 2);  // 蓄力抖动预警
        var rate = this.state === 'charge' ? 12 : 5;
        var opts = {
          flip: this.dir < 0,
          frame: Math.abs(this.vx) > 1 ? ((this.animT * rate) | 0) % 2 : 0,
        };
        if (this.flashT > 0 && (((this.flashT * 15) | 0) % 2 === 0)) {
          drawWhite(ctx, 'guardian', sx, sy, opts);
        } else {
          G.sprites.draw(ctx, 'guardian', sx, sy, opts);
        }
      },
    };
    G.core.add(e);
    return e;
  };
})();
