/* Eldoria 99 · 九十九境 —— 全局命名空间（总架构师所有，其他模块禁止修改本文件） */
(function () {
  'use strict';

  window.G = {
    CONST: {
      TILE: 32, W: 960, H: 540,
      GRAVITY: 2400,
      MOVE: 280,
      JUMP: 830,
      MAX_FALL: 1100,
      COYOTE: 0.08,
      BUFFER: 0.12,
    },

    // 实体工厂：G.factories[ch] = function (col, row) { ... G.core.add(entity) }
    factories: {},

    // 移动平台注册表（physics 载客判定用；levelloader 每次 load 时清空）
    movingPlats: [],

    // 关卡原始定义：世界文件加载时调用 G.registerWorld(n, defs)
    _worlds: {},
    registerWorld: function (n, defs) { this._worlds[n] = defs; },

    // levelloader.buildAll() 之后：G.levels[1..99] 可用
    levels: {},

    // 运行时当前关卡（levelloader.load 设置）
    level: null,

    // renderer 挂载的粒子/飘字系统（可选使用，调用前判空）
    fx: null,

    THEMES: {
      1: { name: '翠绿森林', en: 'Verdant Forest', liquid: 'water', friction: 'normal',
           sky: ['#8ed4f0', '#d8f3e8'], far: '#6faf6b', near: '#4d8f49',
           base: '#5a3d24', top: '#58a84e', accent: '#8fd465', dark: '#2c4a22', liquidCol: '#3f7fd4' },
      2: { name: '幽暗洞窟', en: 'Gloom Caverns', liquid: 'water', friction: 'normal',
           sky: ['#12101f', '#241f38'], far: '#2b2545', near: '#3a3158',
           base: '#4a4266', top: '#6b5f8f', accent: '#9a8ec4', dark: '#171224', liquidCol: '#2f5fa8' },
      3: { name: '远古遗迹', en: 'Ancient Ruins', liquid: 'water', friction: 'normal',
           sky: ['#c9b98a', '#e8dcb8'], far: '#a89468', near: '#8a774d',
           base: '#9c8a5c', top: '#c4b284', accent: '#e0d0a0', dark: '#5c4f30', liquidCol: '#3f7fd4' },
      4: { name: '迷雾沼泽', en: 'Misty Swamp', liquid: 'acid', friction: 'normal',
           sky: ['#3a4a3a', '#5c6e54'], far: '#465a42', near: '#33452f',
           base: '#4a3d2a', top: '#5f7a3f', accent: '#86a852', dark: '#242e1e', liquidCol: '#7ab82a' },
      5: { name: '雪峰', en: 'Frost Peaks', liquid: 'water', friction: 'ice',
           sky: ['#a8c8e8', '#e8f2fa'], far: '#c2d8ec', near: '#9db8d4',
           base: '#7a90a8', top: '#e8f4fc', accent: '#ffffff', dark: '#48607a', liquidCol: '#4f8fd4' },
      6: { name: '烈日沙漠', en: 'Scorch Desert', liquid: 'sand', friction: 'normal',
           sky: ['#f4c860', '#fae8b0'], far: '#e0a850', near: '#c48c3c',
           base: '#c49048', top: '#e8c070', accent: '#f8dc98', dark: '#7a5424', liquidCol: '#d4a034' },
      7: { name: '沉没神殿', en: 'Sunken Temple', liquid: 'water', friction: 'normal',
           sky: ['#0e3a52', '#1e6078'], far: '#1a4a62', near: '#123a4e',
           base: '#2a6a74', top: '#48a0a8', accent: '#70d0cc', dark: '#0c2c38', liquidCol: '#1a5fa8' },
      8: { name: '天空之城', en: 'Sky Bastion', liquid: 'none', friction: 'normal',
           sky: ['#6fb4ec', '#d0ecfc'], far: '#ffffff', near: '#e0f0fa',
           base: '#b0b8c8', top: '#e8ecf4', accent: '#ffffff', dark: '#68788e', liquidCol: '#6fb4ec' },
      9: { name: '熔岩王城', en: 'Magma Keep', liquid: 'lava', friction: 'normal',
           sky: ['#1a0c10', '#38141a'], far: '#3e1a22', near: '#2a1016',
           base: '#4a3038', top: '#6a4048', accent: '#8a5058', dark: '#1e0a0e', liquidCol: '#f45c1c' },
    },
  };
})();
