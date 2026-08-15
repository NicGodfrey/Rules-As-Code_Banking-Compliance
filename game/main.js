/* Eldoria 99 · 九十九境 —— 启动引导（总架构师所有） */
(function () {
  'use strict';

  window.addEventListener('load', function () {
    var canvas = document.getElementById('game');

    G.levelLoader.buildAll();   // 汇总并校验 99 关
    G.sprites.init();           // 预渲染像素美术
    G.input.init(canvas);
    G.renderer.init(canvas);
    G.ui.init();
    G.core.init(canvas);
    G.core.start();

    canvas.focus();
  });
})();
