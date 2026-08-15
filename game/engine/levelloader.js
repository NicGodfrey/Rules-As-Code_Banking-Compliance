/* Eldoria 99 · 九十九境 —— 关卡装载器（Agent 7：engine/levelloader.js）
 * 职责（SPEC §3.7）：
 *   buildAll() —— 把 G._worlds[1..9] 的原始定义汇总为 G.levels[1..99]，
 *                 逐关校验，问题一律 console.warn（不中断、不抛错）。
 *   load(n)    —— 清场 → 解析地图为二维字符网格（实体字符剔除为 '.'，
 *                 'D' 保留为实心瓦片）→ 构建 G.level → 调工厂生成实体。
 */
(function () {
  'use strict';

  var TILE = G.CONST.TILE;

  /* §2.1 唯一词汇表 -------------------------------------------------------- */
  // 留在网格中的地形字符（'D' 为实心锁门，openDoors() 后变 '.'）
  var TERRAIN = { '.': 1, '#': 1, '=': 1, '^': 1, '~': 1, 'D': 1 };
  // 解析时剔除为 '.'、由 G.factories[ch](col,row) 生成实体的字符（含 P，不含 D）
  var ENTITY = {
    P: 1, E: 1, K: 1, C: 1, '*': 1, H: 1, S: 1, B: 1, M: 1, V: 1,
    w: 1, f: 1, j: 1, s: 1, g: 1,
  };

  /* 校验告警（buildAll 汇总统计用） ------------------------------------------ */
  var problems = 0;
  function vwarn(msg) { problems++; console.warn('[levelloader] ' + msg); }

  function label(gid, world, idx, def) {
    var s = '关卡 ' + gid + '（世界' + world + '-' + idx;
    if (def && def.name) s += '「' + def.name + '」';
    return s + '）';
  }

  /* 逐关地图校验：行等长 / 恰 1P 1E / 恰 3* / 字符合法 / 有 D 须有 K，
   * 以及 §2.2 硬性规则的附加提醒（尺寸、金币、红心、守卫者位置）。 */
  function validateMap(def, world, idx, gid) {
    var L = label(gid, world, idx, def);
    var map = def.map;
    if (!Array.isArray(map) || map.length === 0) {
      vwarn(L + '：缺少 map（应为非空字符串数组）');
      return;
    }
    var h = map.length;
    var w0 = (typeof map[0] === 'string') ? map[0].length : 0;
    var counts = {}, illegal = [], r, c, row, ch;

    for (r = 0; r < h; r++) {
      row = map[r];
      if (typeof row !== 'string') {
        vwarn(L + '：第 ' + (r + 1) + ' 行不是字符串（实际为 ' + (typeof row) + '）');
        continue;
      }
      if (row.length !== w0) {
        vwarn(L + '：第 ' + (r + 1) + ' 行长 ' + row.length + '，与首行 ' + w0 + ' 不一致');
      }
      for (c = 0; c < row.length; c++) {
        ch = row.charAt(c);
        if (ENTITY[ch] || ch === 'D') counts[ch] = (counts[ch] || 0) + 1;
        else if (!TERRAIN[ch]) illegal.push('第 ' + (r + 1) + ' 行第 ' + (c + 1) + ' 列 "' + ch + '"');
      }
    }

    var nP = counts.P || 0, nE = counts.E || 0, nStar = counts['*'] || 0;
    var nC = counts.C || 0, nH = counts.H || 0, nK = counts.K || 0;
    var nD = counts.D || 0, nG = counts.g || 0;

    if (nP !== 1) vwarn(L + '：出生点 P 共 ' + nP + ' 个（应恰好 1）');
    if (nE !== 1) vwarn(L + '：出口 E 共 ' + nE + ' 个（应恰好 1）');
    if (nStar !== 3) vwarn(L + '：宝石 * 共 ' + nStar + ' 个（应恰好 3）');
    if (illegal.length) {
      vwarn(L + '：非法字符共 ' + illegal.length + ' 处：' + illegal.slice(0, 8).join('、') +
            (illegal.length > 8 ? ' ……' : ''));
    }
    if (nD > 0 && nK < 1) vwarn(L + '：有 ' + nD + ' 个锁门 D 但没有钥匙 K');

    if (w0 < 40 || w0 > 110) vwarn(L + '：宽 ' + w0 + ' 列，超出 40..110');
    if (h < 18 || h > 24) vwarn(L + '：高 ' + h + ' 行，超出 18..24');
    if (nC < 10 || nC > 40) vwarn(L + '：金币 C 共 ' + nC + ' 个（应 10..40）');
    if (nH > 2) vwarn(L + '：红心 H 共 ' + nH + ' 个（应 ≤ 2）');
    if (nG > 0 && idx !== 11) vwarn(L + '：守卫者 g 只应出现在各世界第 11 关');
    if (nG === 0 && idx === 11) vwarn(L + '：第 11 关应放守卫者 g（守卫者战）');
  }

  /* buildAll ---------------------------------------------------------------- */
  function buildAll() {
    // 就地清空 G.levels（保持对象引用不变，允许重复调用）
    var k;
    for (k in G.levels) {
      if (Object.prototype.hasOwnProperty.call(G.levels, k)) delete G.levels[k];
    }
    problems = 0;

    for (k in G._worlds) {
      if (!(Number(k) >= 1 && Number(k) <= 9)) {
        vwarn('注册了未知世界编号 ' + k + '（应为 1..9），已忽略');
      }
    }

    var world, defs, i, def, idx, idxOk, expected, gid, idOk;
    for (world = 1; world <= 9; world++) {
      defs = G._worlds[world];
      if (!Array.isArray(defs)) {
        vwarn('世界 ' + world + ' 未注册（levels/world' + world + '.js 缺失或未调用 G.registerWorld）');
        continue;
      }
      if (defs.length !== 11) {
        vwarn('世界 ' + world + ' 注册了 ' + defs.length + ' 关（应恰好 11）');
      }

      for (i = 0; i < defs.length; i++) {
        def = defs[i];
        if (!def || typeof def !== 'object') {
          vwarn('世界 ' + world + ' 第 ' + (i + 1) + ' 项不是关卡对象，已跳过');
          continue;
        }
        idx = def.idx;
        idxOk = (typeof idx === 'number' && idx % 1 === 0 && idx >= 1 && idx <= 11);
        if (!idxOk) {
          vwarn('世界 ' + world + ' 第 ' + (i + 1) + ' 项 idx=' + idx + ' 非法（应为整数 1..11）');
        }
        if (def.world !== world) {
          vwarn('世界 ' + world + ' 第 ' + (i + 1) + ' 项 def.world=' + def.world + ' 与注册世界不符');
        }

        // 全局号以 def.id 为准，但校验与 (world-1)*11+idx 的一致性
        expected = idxOk ? (world - 1) * 11 + idx : null;
        gid = def.id;
        idOk = (typeof gid === 'number' && gid % 1 === 0 && gid >= 1 && gid <= 99);
        if (!idOk) {
          if (expected === null) {
            vwarn('世界 ' + world + ' 第 ' + (i + 1) + ' 项 id=' + gid + ' 且 idx 均非法，无法确定全局关卡号，已跳过');
            continue;
          }
          vwarn('世界 ' + world + ' 第 ' + (i + 1) + ' 项 id=' + gid + ' 非法，已按 (world-1)*11+idx=' + expected + ' 注册');
          gid = expected;
        } else if (expected !== null && gid !== expected) {
          vwarn(label(gid, world, idx, def) + '：id=' + gid + ' 与 (world-1)*11+idx=' + expected + ' 不一致（以 id 为准）');
        }

        if (G.levels[gid]) {
          vwarn('全局关卡号 ' + gid + ' 重复注册（世界 ' + world + ' 第 ' + (i + 1) + ' 项与先注册者冲突），后到者已跳过');
          continue;
        }
        G.levels[gid] = def;
        validateMap(def, world, idxOk ? idx : 0, gid);
      }
    }

    var missing = [], n, total = 0;
    for (n = 1; n <= 99; n++) {
      if (G.levels[n]) total++;
      else missing.push(n);
    }
    if (missing.length) vwarn('共缺失 ' + missing.length + ' 关：' + missing.join(','));

    var summary = '[levelloader] buildAll 完成：注册 ' + total + '/99 关，校验发现 ' + problems + ' 处问题';
    if (problems > 0) console.warn(summary);
    else console.log(summary);
    return { total: total, problems: problems };
  }

  /* load -------------------------------------------------------------------- */
  var factoryWarned = {}; // 每个未注册的实体字符仅告警一次（跨 load 生效，避免死亡重载刷屏）

  function load(n) {
    var def = G.levels[n];
    if (!def) {
      console.warn('[levelloader] load(' + n + ')：关卡不存在（尚未 buildAll 或该关缺失）');
      return null;
    }

    // 1) 清场
    if (G.core && typeof G.core.clearEntities === 'function') G.core.clearEntities();
    G.movingPlats.length = 0;
    if (G.core) G.core.hasKey = false;

    // 2) 地图 → 二维字符网格；实体字符剔除为 '.'（记入 spawns），'D' 保留为实心瓦片
    var map = Array.isArray(def.map) ? def.map : [];
    var h = map.length, w = 0, r, c, row;
    for (r = 0; r < h; r++) {
      if (typeof map[r] === 'string' && map[r].length > w) w = map[r].length;
    }
    if (h === 0 || w === 0) {
      console.warn('[levelloader] load(' + n + ')：map 为空，无法加载');
      return null;
    }

    var grid = new Array(h);
    var spawns = [];
    for (r = 0; r < h; r++) {
      row = (typeof map[r] === 'string') ? map[r] : '';
      var line = new Array(w);
      for (c = 0; c < w; c++) {
        var ch = (c < row.length) ? row.charAt(c) : '.'; // 短行右侧按空气补齐
        if (ENTITY[ch]) { spawns.push({ ch: ch, c: c, r: r }); line[c] = '.'; }
        else if (TERRAIN[ch]) line[c] = ch;
        else line[c] = '.'; // 非法字符按空气处理（buildAll 已告警过）
      }
      grid[r] = line;
    }

    // 3) 构建 G.level（先于工厂调用，工厂可安全查询网格）
    //    越界规则：左右 = '#'（侧墙防跑出）；顶部 = '.'（允许跳出上沿）；底部 = '.'（允许坠落死亡）
    var tileAt = function (c, r) {
      if (c < 0 || c >= w) return '#';
      if (r < 0 || r >= h) return '.';
      return grid[r][c];
    };
    var solidAt = function (c, r) {
      var t = tileAt(c, r);
      return t === '#' || t === 'D';
    };
    var openDoors = function () {
      var opened = 0, rr, cc;
      for (rr = 0; rr < h; rr++) {
        for (cc = 0; cc < w; cc++) {
          if (grid[rr][cc] === 'D') { grid[rr][cc] = '.'; opened++; }
        }
      }
      return opened; // tileAt/solidAt 直接读 grid，开门后自然反映
    };

    G.level = {
      n: n,
      def: def,
      w: w,
      h: h,
      pixelW: w * TILE,
      pixelH: h * TILE,
      theme: (typeof def.world === 'number' && def.world >= 1 && def.world <= 9) ? def.world : Math.ceil(n / 11),
      grid: grid,
      tileAt: tileAt,
      solidAt: solidAt,
      openDoors: openDoors,
    };

    // 4) 网格就绪后生成实体：P 优先（G.core.player 先就位），其余按行序
    var spawnOne = function (s) {
      var f = G.factories[s.ch];
      if (typeof f === 'function') {
        f(s.c, s.r);
      } else if (!factoryWarned[s.ch]) {
        factoryWarned[s.ch] = true;
        console.warn('[levelloader] 实体字符 "' + s.ch + '" 未在 G.factories 注册，已跳过' +
                     '（首见于关卡 ' + n + ' 第 ' + (s.r + 1) + ' 行第 ' + (s.c + 1) + ' 列）');
      }
    };
    var i;
    for (i = 0; i < spawns.length; i++) { if (spawns[i].ch === 'P') spawnOne(spawns[i]); }
    for (i = 0; i < spawns.length; i++) { if (spawns[i].ch !== 'P') spawnOne(spawns[i]); }

    return G.level;
  }

  G.levelLoader = { buildAll: buildAll, load: load };
})();
