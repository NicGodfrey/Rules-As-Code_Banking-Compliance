/* Eldoria 99 · 九十九境 —— 输入模块：键盘 + 鼠标（SPEC §3.2，Agent 2 所有） */
(function () {
  'use strict';

  var G = window.G;

  // 物理键 (KeyboardEvent.code) → 动作列表；一个键可映射多个动作（如 ↑/W 同时是 up 和 jump）
  var KEYMAP = {
    ArrowLeft:   ['left'],
    KeyA:        ['left'],
    ArrowRight:  ['right'],
    KeyD:        ['right'],
    ArrowUp:     ['up', 'jump'],
    KeyW:        ['up', 'jump'],
    ArrowDown:   ['down'],
    KeyS:        ['down'],
    Space:       ['jump', 'confirm'],
    KeyZ:        ['jump'],
    Escape:      ['pause'],
    KeyP:        ['pause'],
    KeyR:        ['restart'],
    KeyM:        ['mute'],
    Enter:       ['confirm'],
    NumpadEnter: ['confirm'],
  };

  var ACTIONS = ['left', 'right', 'up', 'down', 'jump', 'pause', 'restart', 'mute', 'confirm'];

  // 这些键的浏览器默认行为（页面滚动等）必须屏蔽
  var PREVENT = {
    ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1,
    Space: 1, PageUp: 1, PageDown: 1,
  };

  // —— 内部状态 ——
  var held = Object.create(null);        // code → true，保证 keydown/keyup 严格配对
  var downCount = Object.create(null);   // action → 按住中的物理键数（多键映射同一动作时引用计数）
  var pressedEdge = Object.create(null); // action → 本帧按下沿
  var mouse = { x: 0, y: 0, clicked: false };
  var canvasRef = null;
  var audioUnlocked = false;

  (function () {
    for (var i = 0; i < ACTIONS.length; i++) {
      downCount[ACTIONS[i]] = 0;
      pressedEdge[ACTIONS[i]] = false;
    }
  })();

  function tryUnlockAudio() {
    if (audioUnlocked) return;
    if (G.audio && typeof G.audio.unlock === 'function') {
      audioUnlocked = true; // 先置位，unlock 内部异常也不至于每次输入都重试
      G.audio.unlock();
    }
  }

  function onKeyDown(e) {
    tryUnlockAudio();
    // 带 Ctrl/Meta/Alt 的组合键留给浏览器（如 Ctrl+R 刷新），不进入游戏
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var code = e.code;
    if (PREVENT[code]) e.preventDefault();
    if (e.repeat) return; // 长按自动重复不产生新的按下沿
    var actions = KEYMAP[code];
    if (!actions || held[code]) return;
    held[code] = true;
    for (var i = 0; i < actions.length; i++) {
      var a = actions[i];
      downCount[a]++;
      pressedEdge[a] = true;
    }
  }

  function onKeyUp(e) {
    var code = e.code;
    if (!held[code]) return;
    held[code] = false;
    var actions = KEYMAP[code];
    if (!actions) return;
    for (var i = 0; i < actions.length; i++) {
      var a = actions[i];
      if (downCount[a] > 0) downCount[a]--;
    }
  }

  // 窗口失焦后浏览器不再派发 keyup，主动清空防止“卡键”
  function releaseAll() {
    held = Object.create(null);
    for (var i = 0; i < ACTIONS.length; i++) {
      downCount[ACTIONS[i]] = 0;
      pressedEdge[ACTIONS[i]] = false;
    }
  }

  // 屏幕坐标 → 960×540 逻辑坐标（canvas 可能被 CSS 缩放）
  function updateMousePos(e) {
    if (!canvasRef) return;
    var rect = canvasRef.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    mouse.x = (e.clientX - rect.left) * (G.CONST.W / rect.width);
    mouse.y = (e.clientY - rect.top) * (G.CONST.H / rect.height);
  }

  function onMouseMove(e) {
    updateMousePos(e);
  }

  function onMouseDown(e) {
    tryUnlockAudio();
    updateMousePos(e); // 未经过 mousemove 直接点击时也有准确坐标
    if (e.button === 0) mouse.clicked = true;
    e.preventDefault(); // 阻止拖选文本 / 中键自动滚动
  }

  G.input = {
    mouse: mouse,

    init: function (canvas) {
      canvasRef = canvas;
      // 各处理函数为固定引用，重复 init 不会导致重复注册
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', releaseAll);
      canvas.addEventListener('mousemove', onMouseMove);
      canvas.addEventListener('mousedown', onMouseDown);
    },

    isDown: function (action) {
      return downCount[action] > 0;
    },

    pressed: function (action) {
      return pressedEdge[action] === true;
    },

    beginFrame: function () {
      // 帧首钩子：输入事件驱动置位、endFrame 统一清除，此处无需处理；保留供 core 调用
    },

    endFrame: function () {
      for (var i = 0; i < ACTIONS.length; i++) pressedEdge[ACTIONS[i]] = false;
      mouse.clicked = false;
    },
  };
})();
