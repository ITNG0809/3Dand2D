// ゲーム実行ランタイム(最小版)。サンドボックス化した iframe の中で単独のクラシックスクリプトとして動く(import不可)。
// エディターから postMessage で { type:'init', project, sceneId, mode, assets } を受け取り、固定タイムステップのゲームループを回す。
// P2では「ループ・一時停止・コマ送り・ログ転送・アセット受け渡し」の土台のみ。3D/2Dの本描画とスクリプトは後続Phaseで実装する。
(function () {
  'use strict';
  var post = function (m) { parent.postMessage(m, '*'); };
  ['log', 'info', 'warn', 'error'].forEach(function (lv) {
    var orig = console[lv];
    console[lv] = function () {
      post({ type: 'log', level: lv === 'log' ? 'info' : lv, msg: Array.prototype.map.call(arguments, String).join(' ') });
      orig.apply(console, arguments);
    };
  });
  addEventListener('error', function (e) { post({ type: 'log', level: 'error', msg: '実行時エラー: ' + e.message + ' (' + e.lineno + '行)' }); });
  addEventListener('unhandledrejection', function (e) { post({ type: 'log', level: 'error', msg: '未処理のPromise拒否: ' + ((e.reason && e.reason.message) || e.reason) }); });

  var cv = document.getElementById('c'), g = cv.getContext('2d');
  var project = null, scene = null, mode = '3d', thumb = null;
  var st = { paused: false, step: 0, frame: 0, time: 0 };
  var DT = 1 / 60, acc = 0, last = 0, fpsT = 0, fpsN = 0, fps = 0;

  function resize() { var r = devicePixelRatio || 1; cv.width = Math.floor(innerWidth * r); cv.height = Math.floor(innerHeight * r); g.setTransform(r, 0, 0, r, 0, 0); }
  addEventListener('resize', resize); resize();

  function update(dt) { st.frame++; st.time += dt; /* P5以降: ここでスクリプトの update() を呼ぶ */ }
  function draw() {
    var w = innerWidth, h = innerHeight;
    g.fillStyle = '#101216'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#2c313a'; g.lineWidth = 1; g.beginPath();
    for (var x = 0; x < w; x += 32) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); }
    for (var y = 0; y < h; y += 32) { g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); }
    g.stroke();
    g.fillStyle = '#e6e8ec'; g.font = '14px system-ui, sans-serif'; g.textBaseline = 'top';
    if (project && scene) {
      g.fillText(project.name + ' / ' + scene.name + (mode === '3d' ? ' (3D)' : ' (2D)'), 12, 10);
      var objs = scene.objects;
      for (var i = 0; i < objs.length; i++) {
        var cx = 70 + (i % 6) * 100, cy = 110 + Math.floor(i / 6) * 100;
        var bob = mode === '3d' ? Math.sin(st.time * 2 + i) * 8 : 0, rot = mode === '3d' ? st.time + i : 0;
        g.save(); g.translate(cx, cy + bob); g.rotate(rot);
        g.fillStyle = '#2d5bd6'; g.fillRect(-28, -28, 56, 56); g.restore();
        g.fillStyle = '#e6e8ec'; g.textAlign = 'center'; g.fillText(objs[i].name, cx, cy + 40); g.textAlign = 'left';
      }
      if (!objs.length) g.fillText('(このシーンにはオブジェクトがありません)', 12, 40);
    }
    if (thumb) { g.drawImage(thumb, w - 76, 10, 64, 64); }
    g.fillStyle = st.paused ? '#f2b84b' : '#9aa3b2';
    g.fillText('frame ' + st.frame + '  t=' + st.time.toFixed(2) + 's  ' + fps + 'fps' + (st.paused ? '  [一時停止]' : ''), 12, h - 24);
  }
  function loop(ts) {
    requestAnimationFrame(loop);
    if (!last) last = ts;
    var d = (ts - last) / 1000; last = ts; if (d > 0.25) d = 0.25;
    if (!st.paused) { acc += d; while (acc >= DT) { update(DT); acc -= DT; } }
    else if (st.step > 0) { update(DT); st.step--; }
    draw();
    fpsN++; fpsT += d;
    if (fpsT >= 0.5) { fps = Math.round(fpsN / fpsT); fpsN = 0; fpsT = 0; post({ type: 'stats', fps: fps, frame: st.frame, time: st.time }); }
  }
  addEventListener('message', function (e) {
    if (e.source !== parent) return;
    var m = e.data; if (!m || typeof m.type !== 'string') return;
    if (m.type === 'init') {
      project = m.project; mode = m.mode;
      scene = project.scenes.filter(function (s) { return s.id === m.sceneId; })[0] || null;
      var imgAsset = (project.assets || []).filter(function (a) { return a.kind === 'image'; })[0];
      if (imgAsset && m.assets && m.assets[imgAsset.id]) createImageBitmap(m.assets[imgAsset.id]).then(function (b) { thumb = b; }).catch(function () {});
      console.info('ランタイム起動: ' + project.name + ' / ' + (scene ? scene.name : '(シーンなし)') + ' / アセット ' + Object.keys(m.assets || {}).length + '件を受信');
    } else if (m.type === 'pause') st.paused = true;
    else if (m.type === 'resume') st.paused = false;
    else if (m.type === 'step') { if (st.paused) st.step++; }
  });
  requestAnimationFrame(loop);
  post({ type: 'ready' });
})();
