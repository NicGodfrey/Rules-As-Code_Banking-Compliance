/* Eldoria 99 · 九十九境 —— 玩家实体（Agent 8 所有）
 * 注册 G.factories['P']：24×30 玩家。移动手感（地面/空中加速、冰面低摩擦）、
 * 跳跃（郊狼时间 + 输入缓冲 + 松键截断变高跳）、下穿单向平台、受伤/无敌/击退、
 * 死亡、踩怪反弹、四态动画。物理位移与碰撞全部交给 G.physics.moveEntity。
 */
(function () {
  'use strict';

  // —— 手感参数 ——
  var GROUND_ACCEL = 2800;  // 地面加/减速 px/s^2
  var AIR_ACCEL    = 1600;  // 空中加/减速 px/s^2
  var ICE_SCALE    = 0.35;  // 冰面主题（friction:'ice'）地面加减速倍率
  var JUMP_CUT     = 0.45;  // 上升中松开跳键：vy *= JUMP_CUT（变高跳）
  var DROP_TIME    = 0.22;  // 下穿单向平台窗口（physics 读取 dropThrough）
  var INVULN_TIME  = 1.0;   // 受伤无敌时长
  var HURT_POSE    = 0.30;  // 受击姿势展示时长
  var KB_LOCK      = 0.12;  // 击退期间短暂锁定输入加速度，让击退可感知
  var RUN_MIN      = 30;    // 地面速度阈值：超过则播 run 动画

  function sfx(name) { if (G.audio && G.audio.sfx) G.audio.sfx(name); }

  // 匀加速逼近目标速度（加减速对称）
  function approach(cur, target, step) {
    if (cur < target) return Math.min(cur + step, target);
    if (cur > target) return Math.max(cur - step, target);
    return cur;
  }

  function makePlayer(col, row) {
    var C = G.CONST;
    return {
      // —— 通用实体形状（SPEC §4）：出生对齐瓦片底部居中 ——
      x: col * C.TILE + (C.TILE - 24) / 2,
      y: row * C.TILE + (C.TILE - 30),
      w: 24, h: 30,
      vx: 0, vy: 0,
      alive: true, z: 10, type: 'player',
      onGround: false, hitWall: false, hitCeil: false,
      noGravity: false,

      // —— 对外暴露状态 ——
      hp: 3, hpMax: 5,
      facing: 1,              // 1 右 / -1 左
      dropThrough: false,     // physics 据此忽略单向平台
      invuln: 0,

      // —— 内部计时器/状态 ——
      coyote: 0, jumpBuf: 0, dropTimer: 0,
      hurtPose: 0, kbLock: 0,
      _jumping: false,        // 仅玩家主动起跳为 true（弹簧/反弹不可截断）
      _dead: false,
      _runPhase: 0, _clock: 0,

      update: function (dt) {
        if (!this.alive || this._dead) return;
        var C = G.CONST, inp = G.input;

        this._clock += dt;
        if (this.invuln > 0) this.invuln -= dt;
        if (this.hurtPose > 0) this.hurtPose -= dt;
        if (this.kbLock > 0) this.kbLock -= dt;
        if (this.dropTimer > 0) {
          this.dropTimer -= dt;
          if (this.dropTimer <= 0) { this.dropTimer = 0; this.dropThrough = false; }
        }

        // —— 水平移动：目标速度 ±MOVE，冰面地面加减速 ×0.35 ——
        var dir = (inp.isDown('right') ? 1 : 0) - (inp.isDown('left') ? 1 : 0);
        if (dir !== 0) this.facing = dir;
        var accel = this.onGround ? GROUND_ACCEL : AIR_ACCEL;
        var th = G.level && G.THEMES[G.level.theme];
        if (this.onGround && th && th.friction === 'ice') accel *= ICE_SCALE;
        if (this.kbLock <= 0) this.vx = approach(this.vx, dir * C.MOVE, accel * dt);

        // 跳跃输入缓冲
        if (inp.pressed('jump')) this.jumpBuf = C.BUFFER;
        else if (this.jumpBuf > 0) this.jumpBuf -= dt;

        // 变高跳：上升中松开跳键截断（每次起跳仅一次）
        if (this._jumping) {
          if (this.vy >= 0) this._jumping = false;
          else if (!inp.isDown('jump')) { this.vy *= JUMP_CUT; this._jumping = false; }
        }

        // —— 位移与碰撞（重力/MAX_FALL/瓦片/移动平台由 physics 负责） ——
        G.physics.moveEntity(this, dt);
        if (!this.alive || this._dead) return;

        // 郊狼时间：落地刷新，离地倒数
        if (this.onGround) this.coyote = C.COYOTE;
        else if (this.coyote > 0) this.coyote -= dt;

        // —— 起跳 / 下穿单向平台（down+jump） ——
        if (this.jumpBuf > 0 && this.dropTimer <= 0) {
          if (this.onGround && inp.isDown('down') && this._onOneWay()) {
            // 下穿：消耗本次跳跃输入，开窗口并轻微下推脱离平台顶
            this.jumpBuf = 0; this.coyote = 0;
            this.dropThrough = true; this.dropTimer = DROP_TIME;
            this.onGround = false;
            this.y += 2;
            if (this.vy < 60) this.vy = 60;
          } else if ((this.onGround || this.coyote > 0) && this.vy >= -1) {
            // vy>=-1 防止覆盖弹簧/尖刺上弹等外部纵向冲量；不存在二段跳
            this.jumpBuf = 0; this.coyote = 0;
            this.vy = -C.JUMP;
            this._jumping = true;
            this.onGround = false;
            sfx('jump');
          }
        }

        // —— 危险瓦片 ——
        var hz = G.physics.hazardAt(this);
        if (hz === 'liquid') { this.die(); return; }
        if (hz === 'spike' && this.hurt(1)) {
          if (!this.alive) return;
          this.vy = -420; // 尖刺：受伤成立时向上轻弹脱离
        }

        // 坠出地图下沿
        if (G.level && this.y > G.level.h * C.TILE + 64) { this.die(); return; }

        // —— 动画时钟：run 帧率随速度 ——
        if (this.onGround && Math.abs(this.vx) > RUN_MIN) {
          this._runPhase += dt * (5 + 9 * Math.abs(this.vx) / C.MOVE);
        } else {
          this._runPhase = 0;
        }
      },

      // 脚下是否为可下穿的单向平台（有实心支撑则宁可正常起跳）
      _onOneWay: function () {
        var L = G.level;
        if (!L || typeof L.tileAt !== 'function') return false;
        var T = G.CONST.TILE;
        var r = Math.floor((this.y + this.h + 1) / T);
        if (r < 0 || r >= L.h) return false;
        var c0 = Math.max(0, Math.floor((this.x + 1) / T));
        var c1 = Math.min(L.w - 1, Math.floor((this.x + this.w - 1) / T));
        var found = false;
        for (var c = c0; c <= c1; c++) {
          var t = L.tileAt(c, r);
          if (t === '#' || t === 'D') return false;
          if (t === '=') found = true;
        }
        return found;
      },

      // 受伤：无敌期内忽略；返回是否实际造成伤害（尖刺据此决定是否上弹）
      hurt: function (n, srcX) {
        if (this._dead || !this.alive || this.invuln > 0) return false;
        this.hp -= n;
        this.invuln = INVULN_TIME;
        this.hurtPose = HURT_POSE;
        this.kbLock = KB_LOCK;
        // 击退：已知伤害源 x 则背离之，否则反向当前朝向；并向上弹起
        var away = (typeof srcX === 'number')
          ? (this.x + this.w / 2 < srcX ? -1 : 1)
          : -this.facing;
        this.vx = away * 260;
        this.vy = -320;
        this.onGround = false;
        this._jumping = false;
        sfx('hurt');
        if (this.hp <= 0) this.die();
        return true;
      },

      // 死亡（防重入：一帧内多个来源只结算一次）
      die: function () {
        if (this._dead) return;
        this._dead = true;
        this.alive = false;
        this.dropThrough = false;
        this.vx = 0; this.vy = 0;
        sfx('die');
        if (G.fx && G.fx.burst) {
          G.fx.burst(this.x + this.w / 2, this.y + this.h / 2, '#e04848', 18);
        }
        G.core.playerDied();
      },

      // 踩怪反弹（敌人侧调用）；不可被松键截断
      bounce: function () {
        this.vy = -0.6 * G.CONST.JUMP;
        this.onGround = false;
        this.coyote = 0;
        this._jumping = false;
        this.dropThrough = false;
        this.dropTimer = 0;
      },

      draw: function (ctx, cam) {
        if (!this.alive) return;
        // 无敌闪烁：每 0.08s 跳帧隐藏
        if (this.invuln > 0 && (Math.floor(this.invuln / 0.08) & 1) === 1) return;

        var name, frame = 0;
        if (this.hurtPose > 0) {
          name = 'player_hurt';
        } else if (!this.onGround) {
          name = 'player_jump';
        } else if (Math.abs(this.vx) > RUN_MIN) {
          name = 'player_run';
          frame = Math.floor(this._runPhase) % 4;
        } else {
          name = 'player_idle';
          frame = Math.floor(this._clock * 2) % 2;
        }
        // 精灵 32×32：向左上偏移使 24×30 碰撞盒居中
        var sx = Math.round(this.x - cam.x - (32 - this.w) / 2);
        var sy = Math.round(this.y - cam.y - (32 - this.h) / 2);
        G.sprites.draw(ctx, name, sx, sy, { flip: this.facing < 0, frame: frame });
      },
    };
  }

  G.factories['P'] = function (col, row) {
    var p = makePlayer(col, row);
    G.core.add(p);
    G.core.player = p;
    return p;
  };
})();
