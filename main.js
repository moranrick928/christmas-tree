/* 二十二帧 —— 场景、交互、音乐 */
(function () {
  'use strict';

  var __dbg = document.getElementById('fps');
  function __log(msg) {
    if (!__dbg) return;
    __dbg.style.display = 'block';
    __dbg.style.color = '#ff8080';
    __dbg.style.maxWidth = '92vw';
    __dbg.style.whiteSpace = 'pre-wrap';
    __dbg.style.background = 'rgba(0,0,0,.85)';
    __dbg.style.padding = '6px';
    __dbg.textContent = (__dbg.textContent + '\n' + msg).slice(-900);
  }
  window.addEventListener('error', function (e) { __log('ERR ' + (e.message || '') + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno); });
  var __ce = console.error;
  console.error = function () { try { __log('CE ' + Array.prototype.join.call(arguments, ' ').slice(0, 400)); } catch (x) {} __ce.apply(console, arguments); };
  var __cw = console.warn;
  console.warn = function () { try { __log('CW ' + Array.prototype.join.call(arguments, ' ').slice(0, 300)); } catch (x) {} __cw.apply(console, arguments); };

  var CONFIG = window.__CONFIG__ || {};
  var PHOTOS = window.__PHOTOS__ || [];
  var CAPTIONS = CONFIG.captions || [];

  var isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  var isMobile = /Android|iPhone|iPad|iPod|Mobile|MicroMessenger/i.test(navigator.userAgent) || window.innerWidth < 760;
  var PR = Math.min(window.devicePixelRatio || 1, isMobile ? 1.75 : 2);

  var TREE_H = 9.6, TREE_R = 2.95;
  var N = isMobile ? 15000 : 34000;

  /* ---------------- 音乐 ---------------- */
  var Audio = (function () {
    var ctx = null, master = null, delay = null, fb = null, wet = null, sfx = null;
    var playing = false, timer = null, nextBeat = 0, queue = [], startedAt = 0;
    var BPM = 70, SPB = 60 / BPM;

    var MELODY = "1 2 3 - 4 3 - - | 2 3 2 3 2 - - - | 1 - 1 2 3 - - - | 5 - 6 - 1' - - - |" +
                 "1' 2' 1' b6 6 - - - | 5 - 4 3 2 - - - | 3 2 3 2 1 - - - | 1 - - - - - - -";
    var CHORDS = [1, 5, 2, 4, 1, 5, 4, 1]; // 级数
    var SCALE = [0, 2, 4, 5, 7, 9, 11];

    function midiOf(tok) {
      var m = /^([b#]?)([1-7])([']*)([,]*)$/.exec(tok);
      if (!m) return null;
      var acc = m[1] === 'b' ? -1 : (m[1] === '#' ? 1 : 0);
      var deg = parseInt(m[2], 10) - 1;
      return 62 + SCALE[deg] + acc + (m[3].length * 12) - (m[4].length * 12);
    }

    function buildEvents() {
      var bars = MELODY.split('|'), ev = [];
      var t = 0;
      for (var b = 0; b < bars.length; b++) {
        var toks = bars[b].trim().split(/\s+/), beat = t;
        var last = null;
        for (var i = 0; i < toks.length; i++) {
          var tk = toks[i];
          if (tk === '-') { if (last) last.dur += 0.5; beat += 0.5; continue; }
          var m = midiOf(tk);
          if (m) {
            last = { t: beat, midi: m, dur: 0.5, vel: 0.5, kind: 'm' };
            ev.push(last);
          }
          beat += 0.5;
        }
        // 左手琶音
        var root = 62 - 12 + SCALE[(CHORDS[b] - 1)];
        var arp = [0, 7, 12, 7];
        for (var k = 0; k < 4; k++) {
          ev.push({ t: t + k * 1.0, midi: root + arp[k], dur: 1.2, vel: 0.17, kind: 'a' });
        }
        t += 4;
      }
      ev.sort(function (x, y) { return x.t - y.t; });
      return { ev: ev, total: t };
    }

    var song = buildEvents();

    function init() {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.0;
      delay = ctx.createDelay(); delay.delayTime.value = 0.26;
      fb = ctx.createGain(); fb.gain.value = 0.3;
      wet = ctx.createGain(); wet.gain.value = 0.26;
      delay.connect(fb); fb.connect(delay);
      delay.connect(wet); wet.connect(master);
      master.connect(ctx.destination);
      sfx = ctx.createGain(); sfx.gain.value = 0.34; sfx.connect(ctx.destination);
      return true;
    }

    function voice(midi, when, dur, vel) {
      var f = 440 * Math.pow(2, (midi - 69) / 12);
      var out = ctx.createGain();
      out.gain.value = vel;
      out.connect(master); out.connect(delay);
      var partials = [[1, 1.0, 1.9], [2, 0.26, 1.2], [3.01, 0.12, 0.8], [5.02, 0.05, 0.5]];
      for (var i = 0; i < partials.length; i++) {
        var p = partials[i];
        var o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.value = f * p[0] * (1 + (Math.random() - 0.5) * 0.0015);
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, p[1] * vel), when + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, when + p[2]);
        o.connect(g); g.connect(out);
        o.start(when); o.stop(when + p[2] + 0.05);
      }
    }

    function tick() {
      if (!playing || !ctx) return;
      var now = ctx.currentTime, horizon = now + 0.45;
      while (nextBeat * SPB + startedAt < horizon) {
        var bt = nextBeat % song.total;
        for (var i = 0; i < song.ev.length; i++) {
          var e = song.ev[i];
          if (Math.abs(e.t - bt) < 0.001) {
            voice(e.midi, startedAt + nextBeat * SPB, e.dur * SPB, e.vel * (e.kind === 'a' ? 1 : 1.15));
          }
        }
        nextBeat += 0.5;
        if (nextBeat > 4000) { nextBeat = 0; startedAt = now; }
      }
    }

    return {
      start: function () {
        if (!ctx && !init()) return;
        if (ctx.state === 'suspended') ctx.resume();
        if (playing) return;
        playing = true;
        startedAt = ctx.currentTime + 0.12;
        nextBeat = 0;
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(0.0001, ctx.currentTime);
        master.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 2.4);
        timer = setInterval(tick, 60);
        tick();
      },
      stop: function () {
        playing = false;
        if (timer) clearInterval(timer);
        if (ctx && master) {
          master.gain.cancelScheduledValues(ctx.currentTime);
          master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.25);
        }
      },
      resume: function () {
        if (ctx && ctx.state === 'suspended') ctx.resume();
        if (!playing) { playing = true; startedAt = ctx.currentTime + 0.05; nextBeat = 0; timer = setInterval(tick, 60); tick(); }
      },
      isPlaying: function () { return playing; },
      pulse: function () {
        if (!playing || !ctx) return 0;
        var ph = ((ctx.currentTime - startedAt) / SPB) % 1;
        if (ph < 0) ph += 1;
        return Math.exp(-ph * 3.0) * (0.6 + 0.4 * Math.cos(ph * 6.283));
      },
      ding: function (freq) {
        if (!ctx && !init()) return;
        if (ctx.state === 'suspended') ctx.resume();
        var f = freq || 880, when = ctx.currentTime + 0.02;
        var out = ctx.createGain();
        out.gain.setValueAtTime(0.0001, when);
        out.gain.exponentialRampToValueAtTime(0.45, when + 0.008);
        out.gain.exponentialRampToValueAtTime(0.0001, when + 2.6);
        out.connect(sfx || ctx.destination);
        var ps = [[1, 0.5, 2.4], [2.01, 0.15, 1.3], [3.02, 0.05, 0.8]];
        for (var i = 0; i < ps.length; i++) {
          var o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * ps[i][0];
          var g = ctx.createGain(); g.gain.value = ps[i][1];
          o.connect(g); g.connect(out); o.start(when); o.stop(when + ps[i][2]);
        }
      }
    };
  })();

  /* ---------------- 场景 ---------------- */
  var canvas = document.getElementById('c');
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !isMobile, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(PR);
  renderer.setSize(window.innerWidth, window.innerHeight);
  if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;

  var scene = new THREE.Scene();
  var ASP = window.innerWidth / window.innerHeight;
  var NARROW = ASP < 0.78;
  var camera = new THREE.PerspectiveCamera(NARROW ? 54 : (isMobile ? 52 : 46), ASP, 0.1, 400);
  var target = new THREE.Vector3(0, TREE_H * 0.46, 0);
  var cam = { yaw: 0.35, pitch: 0.12, dist: isMobile ? 19.5 : 16.5, distT: isMobile ? 19.5 : 16.5 };
  if (NARROW) {
    var extra = Math.min(9, Math.max(0, (0.78 - ASP) * 14));
    cam.dist += extra; cam.distT = cam.dist;
  }

  function placeCamera() {
    var cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    camera.position.set(
      Math.sin(cam.yaw) * cam.dist * cp,
      target.y + Math.sin(cam.pitch) * cam.dist,
      Math.cos(cam.yaw) * cam.dist * cp
    );
    camera.lookAt(target);
  }

  var clock = new THREE.Clock();
  var t0 = 0;

  /* ---- 调色板：从 22 张照片里取色 ---- */
  function hex2rgb(h) { return [parseInt(h.substr(1, 2), 16) / 255, parseInt(h.substr(3, 2), 16) / 255, parseInt(h.substr(5, 2), 16) / 255]; }
  var accents = [];
  PHOTOS.forEach(function (p) { (p.palette || []).forEach(function (c) { accents.push(c); }); });
  var accRGB = accents.map(hex2rgb);
  var BASE_LOW = [0.03, 0.16, 0.12], BASE_HIGH = [0.55, 0.44, 0.24];

  /* ---- 粒子 ---- */
  var geo = new THREE.BufferGeometry();
  var posArr = new Float32Array(N * 3);
  var treeArr = new Float32Array(N * 3);
  var scatArr = new Float32Array(N * 3);
  var colArr = new Float32Array(N * 3);
  var sizArr = new Float32Array(N);
  var seedArr = new Float32Array(N);

  var GA = Math.PI * (3 - Math.sqrt(5));
  for (var i = 0; i < N; i++) {
    var u = Math.random();
    var y = Math.pow(u, 0.72) * TREE_H;
    var hN = y / TREE_H;
    var rad = TREE_R * Math.pow(1 - hN, 0.88) * (0.82 + 0.18 * Math.random());
    var ang = y * 2.35 + (i % 17) * 0.37 + Math.random() * 0.55;
    var rr = rad * (0.35 + 0.65 * Math.pow(Math.random(), 0.45));
    var wob = 1 + 0.07 * Math.sin(ang * 5.0 + y * 1.6);
    treeArr[i * 3] = Math.cos(ang) * rr * wob;
    treeArr[i * 3 + 1] = y + (Math.random() - 0.5) * 0.09;
    treeArr[i * 3 + 2] = Math.sin(ang) * rr * wob;

    var sx = (Math.random() - 0.5) * 30, sy = (Math.random() - 0.5) * 18, sz = (Math.random() - 0.5) * 30;
    scatArr[i * 3] = sx; scatArr[i * 3 + 1] = sy + 5; scatArr[i * 3 + 2] = sz;

    posArr[i * 3] = scatArr[i * 3];
    posArr[i * 3 + 1] = scatArr[i * 3 + 1];
    posArr[i * 3 + 2] = scatArr[i * 3 + 2];

    var mixv = hN;
    var base = [
      BASE_LOW[0] + (BASE_HIGH[0] - BASE_LOW[0]) * mixv,
      BASE_LOW[1] + (BASE_HIGH[1] - BASE_LOW[1]) * mixv,
      BASE_LOW[2] + (BASE_HIGH[2] - BASE_LOW[2]) * mixv
    ];
    if (Math.random() < 0.2) {
      var a = accRGB[(Math.random() * accRGB.length) | 0];
      if (a) base = [base[0] * 0.45 + a[0] * 0.75, base[1] * 0.45 + a[1] * 0.75, base[2] * 0.45 + a[2] * 0.75];
    }
    var lum = 0.72 + Math.random() * 0.5;
    colArr[i * 3] = Math.min(1, base[0] * lum);
    colArr[i * 3 + 1] = Math.min(1, base[1] * lum);
    colArr[i * 3 + 2] = Math.min(1, base[2] * lum);

    sizArr[i] = (isMobile ? 1.55 : 1.35) * (0.55 + Math.random() * 0.95);
    seedArr[i] = Math.random();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('aTree', new THREE.BufferAttribute(treeArr, 3));
  geo.setAttribute('aScatter', new THREE.BufferAttribute(scatArr, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colArr, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizArr, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seedArr, 1));

  var VERT = [
    'attribute vec3 aTree;',
    'attribute vec3 aScatter;',
    'attribute vec3 aColor;',
    'attribute float aSize;',
    'attribute float aSeed;',
    'uniform float uMorph;',
    'uniform float uTime;',
    'uniform float uPR;',
    'uniform float uReflect;',
    'uniform float uLight;',
    'uniform vec3 uRepel;',
    'uniform float uRepelR;',
    'uniform float uRepelT;',
    'uniform float uSweep;',
    'uniform float uSweepAmp;',
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main(){',
    '  vec3 p = mix(aScatter, aTree, uMorph);',
    '  float w = 0.16 * (1.0 - uMorph * 0.55);',
    '  p.x += sin(uTime * 0.7 + aSeed * 41.0) * w;',
    '  p.y += sin(uTime * 0.55 + aSeed * 17.0) * w * 0.7;',
    '  p.z += cos(uTime * 0.62 + aSeed * 67.0) * w;',
    '  vec3 rd = p - uRepel;',
    '  float rl = length(rd);',
    '  float rf = 1.0 - smoothstep(0.0, uRepelR, rl);',
    '  p += (rd / max(rl, 0.0001)) * rf * uRepelT * (0.45 + 0.95 * aSeed);',
    '  if (uReflect > 0.5) { p.y = -p.y * 0.88; p.x *= 1.04; p.z *= 1.04; }',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  float tw = 0.6 + 0.4 * sin(uTime * 2.1 + aSeed * 61.0);',
    '  gl_PointSize = aSize * uPR * (60.0 / max(1.0, -mv.z)) * (0.75 + 0.45 * tw);',
    '  vColor = aColor * (0.75 + 0.55 * uLight);',
    '  float swf = uSweepAmp * (1.0 - smoothstep(0.0, 0.42, abs(p.y - uSweep)));',
    '  vColor += vec3(1.0, 0.84, 0.58) * swf * 1.15;',
    '  gl_PointSize *= (1.0 + swf * 0.5);',
    '  float vis = 0.22 + 0.78 * uMorph;',
    '  vAlpha = min(1.0, (0.3 + 0.7 * tw) * vis + swf * 0.52);',
    '  if (uReflect > 0.5) { vAlpha *= 0.16 * clamp(1.0 + p.y / 7.0, 0.0, 1.0); }',
    '}'
  ].join('\n');

  var FRAG = [
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main(){',
    '  vec2 d = gl_PointCoord - vec2(0.5);',
    '  float r = length(d);',
    '  if (r > 0.5) discard;',
    '  float a = smoothstep(0.5, 0.0, r);',
    '  a = pow(a, 2.0);',
    '  gl_FragColor = vec4(vColor, a * vAlpha);',
    '}'
  ].join('\n');

  function mkMat(reflect) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uMorph: { value: 0 }, uTime: { value: 0 }, uPR: { value: PR },
        uReflect: { value: reflect ? 1 : 0 }, uLight: { value: 0 },
        uRepel: { value: new THREE.Vector3(0, -999, 0) }, uRepelR: { value: 3.0 }, uRepelT: { value: 0 },
        uSweep: { value: -99 }, uSweepAmp: { value: 0 }
      },
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.AdditiveBlending
    });
  }
  var matTree = mkMat(false), matRef = mkMat(true);
  var ptsTree = new THREE.Points(geo, matTree);
  var ptsRef = new THREE.Points(geo, matRef);
  ptsRef.frustumCulled = false;
  scene.add(ptsRef); scene.add(ptsTree);

  /* ---- 地面光斑 ---- */
  (function () {
    var cv = document.createElement('canvas'); cv.width = cv.height = 256;
    var g = cv.getContext('2d');
    var rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    rg.addColorStop(0, 'rgba(150,190,210,0.20)');
    rg.addColorStop(0.45, 'rgba(90,130,160,0.07)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
    var tex = new THREE.CanvasTexture(cv);
    var m = new THREE.Mesh(new THREE.PlaneGeometry(34, 34),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.rotation.x = -Math.PI / 2; m.position.y = -0.02;
    scene.add(m);
  })();

  /* ---- 星空 ---- */
  (function () {
    var n = 700, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      var th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1), r = 70 + Math.random() * 60;
      p[i * 3] = r * Math.sin(ph) * Math.cos(th);
      p[i * 3 + 1] = Math.abs(r * Math.cos(ph)) * 0.7;
      p[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    var c = new THREE.Color(); var col = new Float32Array(n * 3);
    for (var j = 0; j < n; j++) {
      c.setHSL(0.1 + Math.random() * 0.08, 0.25, 0.55 + Math.random() * 0.35);
      col[j * 3] = c.r; col[j * 3 + 1] = c.g; col[j * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var m = new THREE.PointsMaterial({ size: 0.85, vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    scene.add(new THREE.Points(g, m));
  })();

  /* ---- 雪 ---- */
  var snow, snowPos, snowVel;
  (function () {
    var n = isMobile ? 420 : 800;
    snowPos = new Float32Array(n * 3); snowVel = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 34;
      snowPos[i * 3 + 1] = Math.random() * 22;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * 34;
      snowVel[i] = 0.25 + Math.random() * 0.7;
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    var cv = document.createElement('canvas'); cv.width = cv.height = 32;
    var c2 = cv.getContext('2d');
    var rg = c2.createRadialGradient(16, 16, 0, 16, 16, 16);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.35, 'rgba(230,240,255,0.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    c2.fillStyle = rg; c2.fillRect(0, 0, 32, 32);
    var tex = new THREE.CanvasTexture(cv);
    var m = new THREE.PointsMaterial({ size: 0.42, map: tex, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    snow = new THREE.Points(g, m);
    scene.add(snow);
  })();

  /* ---- 顶星 ---- */
  var star;
  (function () {
    var cv = document.createElement('canvas'); cv.width = cv.height = 256;
    var g = cv.getContext('2d');
    var rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    rg.addColorStop(0, 'rgba(255,246,224,1)');
    rg.addColorStop(0.12, 'rgba(255,214,150,0.85)');
    rg.addColorStop(0.36, 'rgba(224,168,92,0.25)');
    rg.addColorStop(1, 'rgba(180,120,50,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
    // 十字星芒
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = 'rgba(255,240,210,0.55)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(128, 34); g.lineTo(128, 222); g.moveTo(34, 128); g.lineTo(222, 128); g.stroke();
    var tex = new THREE.CanvasTexture(cv);
    var m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    star = new THREE.Sprite(m);
    star.position.set(0, TREE_H + 0.55, 0);
    star.scale.set(2.6, 2.6, 1);
    scene.add(star);
  })();

  /* ---- 烟花 ---- */
  var fw = { pts: null, pos: null, vel: null, life: null, n: 520, head: 0 };
  (function () {
    var n = fw.n;
    fw.pos = new Float32Array(n * 3); fw.vel = new Float32Array(n * 3); fw.life = new Float32Array(n);
    var col = new Float32Array(n * 3);
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(fw.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var cv = document.createElement('canvas'); cv.width = cv.height = 32;
    var c2 = cv.getContext('2d');
    var rg = c2.createRadialGradient(16, 16, 0, 16, 16, 16);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    c2.fillStyle = rg; c2.fillRect(0, 0, 32, 32);
    var m = new THREE.PointsMaterial({ size: 0.32, map: new THREE.CanvasTexture(cv), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.95 });
    fw.pts = new THREE.Points(g, m);
    fw.pts.frustumCulled = false;
    scene.add(fw.pts);
  })();

  function burst(x, y, z, hue) {
    var per = 72;
    for (var i = 0; i < per; i++) {
      var k = fw.head; fw.head = (fw.head + 1) % fw.n;
      var th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
      var sp = 2.6 + Math.random() * 5.2;
      fw.pos[k * 3] = x; fw.pos[k * 3 + 1] = y; fw.pos[k * 3 + 2] = z;
      fw.vel[k * 3] = Math.sin(ph) * Math.cos(th) * sp;
      fw.vel[k * 3 + 1] = Math.cos(ph) * sp;
      fw.vel[k * 3 + 2] = Math.sin(ph) * Math.sin(th) * sp;
      fw.life[k] = 1.0 + Math.random() * 0.6;
      var c = new THREE.Color().setHSL((hue + Math.random() * 0.09) % 1, 0.75, 0.62);
      var ca = fw.pts.geometry.attributes.color;
      ca.array[k * 3] = c.r; ca.array[k * 3 + 1] = c.g; ca.array[k * 3 + 2] = c.b;
      ca.needsUpdate = true;
    }
  }

  /* ---- 冲击波光环 ---- */
  var ringTex = (function () {
    var cv = document.createElement('canvas'); cv.width = cv.height = 256;
    var g = cv.getContext('2d');
    var rg = g.createRadialGradient(128, 128, 74, 128, 128, 127);
    rg.addColorStop(0, 'rgba(255,255,255,0)');
    rg.addColorStop(0.5, 'rgba(255,238,205,0.30)');
    rg.addColorStop(0.74, 'rgba(255,220,160,0.80)');
    rg.addColorStop(0.9, 'rgba(255,196,120,0.42)');
    rg.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = rg; g.beginPath(); g.arc(128, 128, 128, 0, Math.PI * 2); g.fill();
    return new THREE.CanvasTexture(cv);
  })();
  var rings = [], ringHead = 0;
  (function () {
    for (var i = 0; i < 10; i++) {
      var m = new THREE.SpriteMaterial({ map: ringTex, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, opacity: 0 });
      var s = new THREE.Sprite(m);
      s.visible = false;
      s.userData = { t: 1, dur: 1, from: 0.2, to: 3, a0: 1 };
      scene.add(s); rings.push(s);
    }
  })();
  function spawnRing(x, y, z, from, to, dur, alpha, tint) {
    var s = rings[ringHead]; ringHead = (ringHead + 1) % rings.length;
    s.position.set(x, y, z);
    s.userData.t = 0; s.userData.dur = dur; s.userData.from = from; s.userData.to = to; s.userData.a0 = alpha;
    s.material.color.setHex(tint || 0xffffff);
    s.material.opacity = alpha;
    s.scale.setScalar(from);
    s.visible = true;
  }

  /* ---- 上升光尘 ---- */
  var embers = { pos: null, vel: null, n: 150, pts: null };
  (function () {
    var n = embers.n;
    embers.pos = new Float32Array(n * 3);
    embers.vel = new Float32Array(n);
    var col = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, r = Math.random() * 4.6;
      embers.pos[i * 3] = Math.cos(a) * r;
      embers.pos[i * 3 + 1] = -0.5 + Math.random() * 14;
      embers.pos[i * 3 + 2] = Math.sin(a) * r;
      embers.vel[i] = 0.22 + Math.random() * 0.7;
      var c = new THREE.Color().setHSL(0.10 + Math.random() * 0.06, 0.55, 0.6 + Math.random() * 0.22);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(embers.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    var cv = document.createElement('canvas'); cv.width = cv.height = 32;
    var c2 = cv.getContext('2d');
    var rg = c2.createRadialGradient(16, 16, 0, 16, 16, 16);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.5, 'rgba(255,232,190,0.55)');
    rg.addColorStop(1, 'rgba(255,210,150,0)');
    c2.fillStyle = rg; c2.fillRect(0, 0, 32, 32);
    var m = new THREE.PointsMaterial({ size: 0.14, map: new THREE.CanvasTexture(cv), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5, sizeAttenuation: true });
    embers.pts = new THREE.Points(g, m);
    embers.pts.frustumCulled = false;
    scene.add(embers.pts);
  })();

  /* ---- 绕树星轨 ---- */
  var orbits = [];
  (function () {
    var specs = [
      { r: 4.3, n: 120, tilt: 0.34, sp: 0.16, hue: 0.10, y: 3.6 },
      { r: 5.2, n: 150, tilt: -0.55, sp: -0.11, hue: 0.55, y: 5.0 },
      { r: 5.9, n: 130, tilt: 0.95, sp: 0.07, hue: 0.34, y: 2.6 }
    ];
    for (var s = 0; s < specs.length; s++) {
      var sp = specs[s];
      var pos = new Float32Array(sp.n * 3), col = new Float32Array(sp.n * 3);
      for (var i = 0; i < sp.n; i++) {
        var a = (i / sp.n) * Math.PI * 2 + Math.random() * 0.05;
        var rr = sp.r * (0.97 + Math.random() * 0.07);
        pos[i * 3] = Math.cos(a) * rr;
        pos[i * 3 + 1] = (Math.random() - 0.5) * 0.22;
        pos[i * 3 + 2] = Math.sin(a) * rr;
        var c = new THREE.Color().setHSL(sp.hue + Math.random() * 0.04, 0.35, 0.55 + Math.random() * 0.3);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      var m = new THREE.PointsMaterial({ size: 0.1, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
      var p = new THREE.Points(g, m);
      p.frustumCulled = false;
      p.position.y = sp.y;
      p.rotation.x = sp.tilt;
      p.rotation.z = sp.tilt * 0.4;
      p.userData.sp = sp.sp;
      scene.add(p);
      orbits.push(p);
    }
  })();

  /* ---- 背景光晕 ---- */
  var halo = (function () {
    var cv = document.createElement('canvas'); cv.width = cv.height = 256;
    var g = cv.getContext('2d');
    var rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    rg.addColorStop(0, 'rgba(120,180,190,0.42)');
    rg.addColorStop(0.35, 'rgba(90,130,170,0.20)');
    rg.addColorStop(1, 'rgba(40,60,90,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
    var m = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    var s = new THREE.Sprite(m);
    s.position.set(0, 4.6, -3.2);
    s.scale.set(15, 15, 1);
    scene.add(s);
    return s;
  })();

  /* ---- 照片挂饰 ---- */
  var photoGroup = new THREE.Group();
  scene.add(photoGroup);
  var photoMeshes = [], photoIdx = [];

  function polaroidCanvas(img, w, h) {
    var CW = 480, PAD = 20, PH = 440, CH = PH + PAD * 2 + 66;
    var cv = document.createElement('canvas'); cv.width = CW; cv.height = CH;
    var g = cv.getContext('2d');
    g.fillStyle = '#f7f2e7'; g.fillRect(0, 0, CW, CH);
    // 内页阴影
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 14; g.shadowOffsetY = 3;
    g.fillStyle = '#0b0b0b'; g.fillRect(PAD, PAD, CW - PAD * 2, PH);
    g.restore();
    // cover 裁剪
    var ar = w / h, boxW = CW - PAD * 2, boxH = PH;
    var sw = w, sh = h, sx = 0, sy = 0;
    if (ar > boxW / boxH) { sw = h * (boxW / boxH); sx = (w - sw) / 2; }
    else { sh = w / (boxW / boxH); sy = (h - sh) / 2; }
    g.drawImage(img, sx, sy, sw, sh, PAD, PAD, boxW, boxH);
    // 底部留白
    g.fillStyle = 'rgba(247,242,231,0.9)';
    return { canvas: cv, w: CW, h: CH };
  }

  var loaded = 0, total = PHOTOS.length, ready = false;

  function buildPhotos() {
    for (var i = 0; i < PHOTOS.length; i++) {
      (function (p, idx) {
        var img = new Image();
        img.onload = function () {
          var pc = polaroidCanvas(img, img.width, img.height);
          var tex = new THREE.CanvasTexture(pc.canvas);
          if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
          tex.anisotropy = 4;
          var mat = new THREE.MeshBasicMaterial({ map: tex, transparent: false, side: THREE.DoubleSide });
          var ar = pc.w / pc.h;
          var ph = 1.28, pw = ph * ar;
          var mesh = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mat);
          var t = (idx + 0.62) / PHOTOS.length;
          var y = 0.9 + t * (TREE_H - 2.1);
          var rad = TREE_R * Math.pow(1 - t, 0.82) + 0.72;
          var ang = idx * 2.39996 + t * 2.2;
          mesh.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
          mesh.userData = { idx: idx, base: new THREE.Vector3(mesh.position.x, mesh.position.y, mesh.position.z), phase: Math.random() * 6.28, press: 0, vel: 0, hov: 0 };
          mesh.scale.setScalar(0.001);
          photoGroup.add(mesh);
          photoMeshes.push(mesh); photoIdx.push(idx);
          loaded++;
          if (loaded === total) ready = true;
        };
        img.onerror = function () { loaded++; if (loaded === total) ready = true; };
        img.src = 'data:image/jpeg;base64,' + p.b64;
      })(PHOTOS[i], i);
    }
  }

  /* ---- 交互 ---- */
  var raycaster = new THREE.Raycaster();
  var ptr = { down: false, x: 0, y: 0, sx: 0, sy: 0, t: 0, moved: 0, id: null };
  var pinch = { active: false, d0: 0, dist0: 0 };
  var seen = new Array(PHOTOS.length); seen.fill(false);
  var seenCount = 0, finaleDone = false;

  function ndc(x, y) {
    return new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  }
  function pick(x, y) {
    if (!ready) return null;
    raycaster.setFromCamera(ndc(x, y), camera);
    var hits = raycaster.intersectObjects(photoMeshes, false);
    return hits.length ? hits[0].object : null;
  }

  function onDown(e) {
    if (e.touches && e.touches.length === 2) {
      pinch.active = true;
      pinch.d0 = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      pinch.dist0 = cam.distT;
      return;
    }
    var p = e.touches ? e.touches[0] : e;
    ptr.down = true; ptr.x = ptr.sx = p.clientX; ptr.y = ptr.sy = p.clientY;
    ptr.t = performance.now(); ptr.moved = 0;
  }
  function onMove(e) {
    if (e.touches && e.touches.length === 2 && pinch.active) {
      var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      cam.distT = Math.max(9, Math.min(32, pinch.dist0 * (pinch.d0 / Math.max(1, d))));
      return;
    }
    var p0 = e.touches ? e.touches[0] : e;
    if (started && p0 && (!e.touches || ptr.down)) {
      repel.pos.copy(pointerWorld(p0.clientX, p0.clientY));
      repel.want = ptr.down ? 1.0 : 0.6;
      repel.r = 2.9;
      if (!e.touches) {
        var hh = pick(p0.clientX, p0.clientY);
        hoverIdx = hh ? hh.userData.idx : -1;
      }
    }
    if (!ptr.down) return;
    var p = e.touches ? e.touches[0] : e;
    var dx = p.clientX - ptr.x, dy = p.clientY - ptr.y;
    ptr.moved += Math.abs(dx) + Math.abs(dy);
    cam.yaw -= dx * 0.0055;
    cam.pitch = Math.max(-0.12, Math.min(0.72, cam.pitch + dy * 0.0035));
    ptr.x = p.clientX; ptr.y = p.clientY;
  }
  function onUp(e) {
    if (pinch.active) { pinch.active = false; return; }
    if (!ptr.down) return;
    ptr.down = false;
    var dt = performance.now() - ptr.t;
    if (ptr.moved < 12 && dt < 420) {
      var p = (e.changedTouches && e.changedTouches[0]) || e;
      var hit = pick(p.clientX, p.clientY);
      if (hit) openPhoto(hit.userData.idx);
      else if (started) hangOrnament(p.clientX, p.clientY);
    }
  }

  canvas.addEventListener('mousedown', onDown);
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  canvas.addEventListener('touchstart', function (e) { onDown(e); }, { passive: true });
  window.addEventListener('touchmove', function (e) { onMove(e); }, { passive: true });
  window.addEventListener('touchend', onUp);
  canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    cam.distT = Math.max(9, Math.min(32, cam.distT + e.deltaY * 0.012));
  }, { passive: false });

  /* ---- 挂饰：戳树挂星 ---- */
  var ornaments = [], MAX_ORN = 72;
  var glowTex = (function () {
    var cv = document.createElement('canvas'); cv.width = cv.height = 128;
    var g = cv.getContext('2d');
    var rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(255,250,236,1)');
    rg.addColorStop(0.16, 'rgba(255,226,176,0.9)');
    rg.addColorStop(0.46, 'rgba(232,184,112,0.22)');
    rg.addColorStop(1, 'rgba(198,138,58,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(cv);
  })();

  var repel = { pos: new THREE.Vector3(0, -999, 0), t: 0, want: 0, r: 3.0 };
  var hoverIdx = -1;

  var toastEl = document.getElementById('toast'), toastTimer = null;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('on'); }, 1700);
  }

  function pointerWorld(x, y) {
    raycaster.setFromCamera(ndc(x, y), camera);
    var o = raycaster.ray.origin, d = raycaster.ray.direction;
    var t = new THREE.Vector3(0, TREE_H * 0.45, 0).sub(o).dot(d);
    if (!(t > 1)) t = 1;
    return o.clone().addScaledVector(d, t);
  }

  function onCone(pw) {
    var y = Math.max(0.5, Math.min(TREE_H + 0.3, pw.y));
    var hN = Math.max(0, Math.min(1, y / TREE_H));
    var rad = TREE_R * Math.pow(1 - hN, 0.88) * 1.05 + 0.07;
    var dd = Math.hypot(pw.x, pw.z) || 1;
    return new THREE.Vector3(pw.x / dd * rad, y, pw.z / dd * rad);
  }

  function addOrnament(pos) {
    var c = accRGB.length ? accRGB[(Math.random() * accRGB.length) | 0] : [1, 0.85, 0.6];
    var col = new THREE.Color(0.6 + c[0] * 0.4, 0.46 + c[1] * 0.5, 0.32 + c[2] * 0.5);
    var m = new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    var s = new THREE.Sprite(m);
    s.position.copy(pos);
    s.scale.set(0.12, 0.12, 1);
    s.userData = { base: 0.62, basePos: pos.clone(), born: t0, ph: Math.random() * 6.28 };
    scene.add(s);
    ornaments.push(s);
    repel.pos.copy(pos); repel.t = 0; repel.want = 1.5; repel.r = 2.5;
    spawnRing(pos.x, pos.y, pos.z, 0.18, 2.4, 0.9, 0.75);
    var deg = [0, 2, 4, 7, 9][ornaments.length % 5];
    Audio.ding(587.33 * Math.pow(2, deg / 12) * (ornaments.length % 2 ? 1 : 2));
    toast('✦ 挂上一颗 · 共 ' + ornaments.length + ' 颗');
    return true;
  }

  function hangOrnament(x, y) {
    if (ornaments.length >= MAX_ORN) { toast('这棵树已经很满了'); return false; }
    var pw = pointerWorld(x, y);
    if (Math.abs(pw.y - TREE_H * 0.45) > TREE_H * 1.15) return false;
    if (Math.hypot(pw.x, pw.z) > TREE_R * 5.0) return false;
    var pos = onCone(pw);
    for (var i = 0; i < ornaments.length; i++) {
      if (ornaments[i].userData.basePos.distanceTo(pos) < 0.4) return false;
    }
    return addOrnament(pos);
  }


  var focal = document.getElementById('focal');
  var fimg = document.getElementById('fimg');
  var fcap = document.getElementById('fcap');
  var fidx = document.getElementById('fidx');
  var stage = document.getElementById('stage');
  var focalIdx = -1;

  function openPhoto(idx) {
    var p = PHOTOS[idx];
    if (!p) return;
    fimg.src = 'data:image/jpeg;base64,' + p.b64;
    var cap = CAPTIONS[idx] || '';
    fcap.textContent = cap;
    fcap.style.display = cap ? 'block' : 'none';
    fidx.textContent = String(idx + 1).padStart(2, '0') + ' / ' + String(PHOTOS.length).padStart(2, '0');
    focalIdx = idx;
    focal.classList.add('on');
    stage.classList.add('dim');
    var pm = photoMeshes[idx];
    if (pm) {
      var wp = pm.position;
      spawnRing(wp.x, wp.y, wp.z, 0.3, 3.2, 1.0, 0.8);
      burst(wp.x, wp.y, wp.z, 0.09);
      pm.userData.vel += 0.55;
    }
    if (!seen[idx]) {
      seen[idx] = true; seenCount++;
      document.getElementById('count').textContent = String(seenCount).padStart(2, '0') + ' / ' + PHOTOS.length;
      var dots = document.querySelectorAll('#dots i');
      if (dots[idx]) dots[idx].classList.add('on');
      if (seenCount === PHOTOS.length && !finaleDone) { finaleDone = true; setTimeout(finale, 900); }
    }
  }
  function closePhoto() {
    focal.classList.remove('on');
    stage.classList.remove('dim');
  }
  document.getElementById('close').addEventListener('click', closePhoto);
  focal.addEventListener('click', function (e) { if (e.target === focal) closePhoto(); });

  function stepPhoto(d) {
    if (focalIdx < 0) return;
    var n = PHOTOS.length;
    openPhoto(((focalIdx + d) % n + n) % n);
  }
  document.getElementById('prev').addEventListener('click', function (e) { e.stopPropagation(); stepPhoto(-1); });
  document.getElementById('next').addEventListener('click', function (e) { e.stopPropagation(); stepPhoto(1); });
  (function () {
    var sx = 0, sy = 0, ts = 0, live = false;
    focal.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) { live = false; return; }
      live = true; sx = e.touches[0].clientX; sy = e.touches[0].clientY; ts = performance.now();
    }, { passive: true });
    focal.addEventListener('touchend', function (e) {
      if (!live) return; live = false;
      var t = e.changedTouches[0];
      var dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3 && performance.now() - ts < 800) {
        stepPhoto(dx < 0 ? 1 : -1);
      }
    }, { passive: true });
  })();
  window.addEventListener('keydown', function (e) {
    if (!focal.classList.contains('on')) return;
    if (e.key === 'ArrowLeft') stepPhoto(-1);
    else if (e.key === 'ArrowRight') stepPhoto(1);
    else if (e.key === 'Escape') closePhoto();
  });

  /* ---- 结局 ---- */
  var festival = 0, sweepT = -1, sweepHold = -1;
  function finale() {
    document.getElementById('fin').classList.add('on');
    document.getElementById('finSub').textContent = CONFIG.finale || '你被记住的每一帧，都在这里。';
    festival = 1;
    Audio.start();
    sweepT = 0;
    spawnRing(0, 1.1, 0, 0.6, 15, 2.0, 0.62);
    setTimeout(function () { spawnRing(0, 4.2, 0, 0.5, 13, 1.7, 0.5); }, 300);
    setTimeout(function () { spawnRing(0, TREE_H, 0, 0.4, 10, 1.5, 0.55); }, 620);
    var i = 0;
    var iv = setInterval(function () {
      burst((Math.random() - 0.5) * 10, 7 + Math.random() * 6, (Math.random() - 0.5) * 10, 0.08 + Math.random() * 0.1);
      if (++i > 10) clearInterval(iv);
    }, 420);
    burst(0, TREE_H + 0.6, 0, 0.11);
  }
  document.getElementById('again').addEventListener('click', function () {
    document.getElementById('fin').classList.remove('on');
    seen.fill(false); seenCount = 0; finaleDone = false; festival = 0;
    document.getElementById('count').textContent = '00 / ' + PHOTOS.length;
    document.querySelectorAll('#dots i').forEach(function (d) { d.classList.remove('on'); });
  });

  /* ---- HUD ---- */
  (function () {
    var dots = document.getElementById('dots');
    for (var i = 0; i < PHOTOS.length; i++) dots.appendChild(document.createElement('i'));
  })();

  var soundOn = true;
  document.getElementById('tSound').addEventListener('click', function () {
    soundOn = !soundOn;
    this.classList.toggle('off', !soundOn);
    if (soundOn) Audio.start(); else Audio.stop();
  });
  document.getElementById('tWall').addEventListener('click', function () {
    try {
      renderer.render(scene, camera);
      var url = renderer.domElement.toDataURL('image/jpeg', 0.94);
      var a = document.createElement('a');
      a.href = url; a.download = '二十二帧.jpg'; a.click();
    } catch (err) {
      alert('这台设备不支持直接保存，长按画面截图吧');
    }
  });

  /* ---- 开场 ---- */
  var started = false, morph = 0, morphTarget = 0, light = 0;
  document.getElementById('enter').addEventListener('click', function () {
    if (started) return;
    started = true;
    document.getElementById('cover').classList.add('gone');
    document.getElementById('hud').classList.add('on');
    Audio.start();
    morphTarget = 1;
    setTimeout(function () { star.material.opacity = 0.85; }, 3200);
  });

  /* ---- 主循环 ---- */
  var fpsEl = document.getElementById('fps');
  var frame = 0;
  function loop() {
    requestAnimationFrame(loop);
    var dt = Math.min(clock.getDelta(), 0.05);
    t0 += dt;
    frame++;
    var bp = Audio.pulse();

    morph += (morphTarget - morph) * Math.min(1, dt * 1.15);
    var m = morph < 0 ? 0 : (morph > 1 ? 1 : morph);
    var ease = m < 0.5 ? 2 * m * m : -1 + (4 - 2 * m) * m;

    matTree.uniforms.uMorph.value = ease;
    matRef.uniforms.uMorph.value = ease;
    matTree.uniforms.uTime.value = t0;
    matRef.uniforms.uTime.value = t0;
    light = Math.max(light, m * 0.9);
    matTree.uniforms.uLight.value = light + festival * 0.13 * (0.6 + 0.4 * Math.sin(t0 * 3));
    matRef.uniforms.uLight.value = matTree.uniforms.uLight.value;

    // 星尘排斥力场 + 挂饰
    repel.want = Math.max(0, repel.want - dt * 2.1);
    repel.t += (repel.want - repel.t) * Math.min(1, dt * 9);
    matTree.uniforms.uRepel.value.copy(repel.pos);
    matTree.uniforms.uRepelR.value = repel.r;
    matTree.uniforms.uRepelT.value = repel.t;
    matRef.uniforms.uRepel.value.copy(repel.pos);
    matRef.uniforms.uRepelR.value = repel.r;
    matRef.uniforms.uRepelT.value = repel.t * 0.65;

    for (var oi = 0; oi < ornaments.length; oi++) {
      var orn = ornaments[oi], od = orn.userData;
      var age = t0 - od.born;
      var k = Math.min(1, age * 3.4);
      var tw = 0.82 + 0.18 * Math.sin(t0 * 3.0 + od.ph);
      orn.scale.setScalar(Math.max(0.001, od.base * k * tw));
      orn.material.opacity = Math.min(1, age * 2.6) * (0.7 + 0.3 * Math.sin(t0 * 2.2 + od.ph));
      orn.position.y = od.basePos.y + Math.sin(t0 * 0.75 + od.ph) * 0.035;
    }

    // 逐层点亮
    if (sweepHold >= 0) {
      var syh = -1.4 + sweepHold * (TREE_H + 2.8);
      matTree.uniforms.uSweep.value = syh;
      matRef.uniforms.uSweep.value = syh;
      matTree.uniforms.uSweepAmp.value = 1;
      matRef.uniforms.uSweepAmp.value = 1;
    } else if (sweepT >= 0) {
      sweepT += dt / 2.6;
      if (sweepT >= 1) {
        sweepT = -1;
        matTree.uniforms.uSweepAmp.value = 0;
        matRef.uniforms.uSweepAmp.value = 0;
      } else {
        var sy2 = -1.4 + sweepT * (TREE_H + 2.8);
        matTree.uniforms.uSweep.value = sy2;
        matRef.uniforms.uSweep.value = sy2;
        matTree.uniforms.uSweepAmp.value = 1;
        matRef.uniforms.uSweepAmp.value = 1;
      }
    }

    // 冲击波光环
    for (var ri = 0; ri < rings.length; ri++) {
      var rs = rings[ri];
      if (!rs.visible) continue;
      var ru = rs.userData;
      ru.t += dt / ru.dur;
      if (ru.t >= 1) { rs.visible = false; rs.material.opacity = 0; continue; }
      var re = 1 - Math.pow(1 - ru.t, 2.2);
      rs.scale.setScalar(ru.from + (ru.to - ru.from) * re);
      rs.material.opacity = ru.a0 * Math.pow(1 - ru.t, 1.7);
    }

    // 光尘上升
    var ep = embers.pts.geometry.attributes.position;
    for (var ei = 0; ei < embers.n; ei++) {
      var ey = ep.array[ei * 3 + 1] + embers.vel[ei] * dt;
      var ex = ep.array[ei * 3] + Math.sin(t0 * 0.8 + ei) * dt * 0.1;
      var ez = ep.array[ei * 3 + 2] + Math.cos(t0 * 0.7 + ei * 1.3) * dt * 0.1;
      if (ey > 13.5) {
        ey = -0.6;
        var na = Math.random() * Math.PI * 2, nr = Math.random() * 4.4;
        ex = Math.cos(na) * nr; ez = Math.sin(na) * nr;
      }
      ep.array[ei * 3] = ex; ep.array[ei * 3 + 1] = ey; ep.array[ei * 3 + 2] = ez;
    }
    ep.needsUpdate = true;
    embers.pts.material.opacity = Math.min(1, m * 1.6) * (0.16 + 0.24 * Math.min(1, m)) + festival * 0.08 + bp * 0.09;

    // 绕树星轨
    for (var oi2 = 0; oi2 < orbits.length; oi2++) {
      var ob = orbits[oi2];
      ob.rotation.y += dt * ob.userData.sp * (1 + festival * 1.6);
      ob.material.opacity = Math.min(1, m * 1.5) * (0.2 + 0.12 * Math.sin(t0 * 0.9 + oi2)) + festival * 0.14 + bp * 0.1;
    }

    // 背景光晕
    var hp = 1 + 0.045 * Math.sin(t0 * 0.8);
    halo.scale.set(13 * hp, 13 * hp, 1);
    halo.material.opacity = Math.min(1, m) * (0.035 + 0.014 * Math.sin(t0 * 0.85)) + festival * 0.05 + bp * 0.022;

    cam.dist += (cam.distT - cam.dist) * Math.min(1, dt * 6);
    if (!ptr.down) cam.yaw += dt * 0.045;
    placeCamera();

    // 照片：浮现 + 呼吸 + 朝向
    for (var i = 0; i < photoMeshes.length; i++) {
      var mesh = photoMeshes[i], ud = mesh.userData;
      var appear = Math.max(0, Math.min(1, (m - 0.55) / 0.45));
      ud.press += ud.vel * dt * 14;
      ud.vel += (-ud.press * 26 - ud.vel * 6) * dt;
      ud.hov += ((ud.idx === hoverIdx ? 1 : 0) - ud.hov) * Math.min(1, dt * 9);
      var sc = appear * (1 + ud.hov * 0.13);
      var squash = 1 - ud.press * 0.16;
      mesh.scale.setScalar(Math.max(0.001, sc * squash));
      mesh.position.y = ud.base.y + Math.sin(t0 * 0.9 + ud.phase) * 0.075 + ud.hov * 0.08;
      mesh.position.x = ud.base.x + Math.sin(t0 * 0.6 + ud.phase * 1.7) * 0.035;
      var tmp = new THREE.Vector3().copy(camera.position);
      mesh.lookAt(tmp);
      mesh.rotation.z += Math.sin(t0 * 0.5 + ud.phase) * 0.02;
      mesh.visible = sc > 0.01;
    }

    // 雪
    var sp = snow.geometry.attributes.position;
    for (var s = 0; s < sp.count; s++) {
      var yy = sp.array[s * 3 + 1] - snowVel[s] * dt * 1.7;
      var xx = sp.array[s * 3] + Math.sin(t0 * 0.4 + s) * dt * 0.35;
      if (yy < -1.2) { yy = 21; xx = (Math.random() - 0.5) * 34; }
      sp.array[s * 3 + 1] = yy; sp.array[s * 3] = xx;
    }
    sp.needsUpdate = true;

    // 烟花
    var fp = fw.pts.geometry.attributes.position;
    var alive = false;
    for (var k = 0; k < fw.n; k++) {
      if (fw.life[k] > 0) {
        alive = true;
        fw.life[k] -= dt;
        fw.vel[k * 3 + 1] -= 3.1 * dt;
        fw.pos[k * 3] += fw.vel[k * 3] * dt;
        fw.pos[k * 3 + 1] += fw.vel[k * 3 + 1] * dt;
        fw.pos[k * 3 + 2] += fw.vel[k * 3 + 2] * dt;
        fw.vel[k * 3] *= 0.988; fw.vel[k * 3 + 2] *= 0.988;
        if (fw.life[k] <= 0) { fw.pos[k * 3 + 1] = -999; }
      }
      fp.array[k * 3] = fw.pos[k * 3];
      fp.array[k * 3 + 1] = fw.pos[k * 3 + 1];
      fp.array[k * 3 + 2] = fw.pos[k * 3 + 2];
    }
    fp.needsUpdate = true;

    // 顶星
    if (star.material.opacity > 0) {
      var pl = 1 + 0.09 * Math.sin(t0 * 2.2) + festival * 0.35 * (0.5 + 0.5 * Math.sin(t0 * 7)) + bp * 0.05;
      star.scale.set(2.6 * pl, 2.6 * pl, 1);
      if (festival) star.material.opacity = 0.85 + 0.15 * Math.sin(t0 * 5);
    }

    renderer.render(scene, camera);
  }

  /* ---- 截图/自检模式 ---- */
  var AUTO = /[?&]auto=1/.test(location.search);
  if (AUTO) {
    var Q = new URLSearchParams(location.search);
    var dg = document.createElement('div');
    dg.id = 'diag';
    dg.style.cssText = 'position:fixed;left:8px;top:8px;z-index:200;color:#7f7;font:11px monospace;background:#000;padding:6px;white-space:pre;max-width:70vw';
    document.body.appendChild(dg);
    setInterval(function () {
      dg.textContent = [
        'morph=' + morph.toFixed(2),
        'ready=' + ready + ' loaded=' + loaded,
        'meshes=' + photoMeshes.length,
        'pts=' + renderer.info.render.points + ' tri=' + renderer.info.render.triangles,
        'cam=' + camera.position.toArray().map(function (v) { return v.toFixed(1); }).join(','),
        'dist=' + cam.dist.toFixed(1),
        'photo0=' + (photoMeshes[0] ? photoMeshes[0].position.toArray().map(function (v) { return v.toFixed(1); }).join(',') + ' s=' + photoMeshes[0].scale.x.toFixed(2) : 'none'),
        'fps=' + (document.getElementById('fps').textContent || '')
      ].join('\n');
    }, 900);
    if (Q.get('noov') === '1') { dg.style.display = 'none'; }
    setTimeout(function () {
      var e = document.getElementById('enter');
      if (e && !started) { e.click(); }
      morph = 1; morphTarget = 1; light = 0.9;
      star.material.opacity = 0.85;
      document.getElementById('cover').classList.add('gone');
      document.getElementById('hud').classList.add('on');
    }, 400);
    if (Q.get('orn')) {
      setTimeout(function () {
        var n = Math.min(MAX_ORN, parseInt(Q.get('orn'), 10) || 0);
        for (var i = 0; i < n; i++) {
          var ang = i * 2.39996, yy = 0.9 + (i / Math.max(1, n)) * (TREE_H - 2.2);
          var hN = Math.max(0, Math.min(1, yy / TREE_H));
          var rad = TREE_R * Math.pow(1 - hN, 0.88) * 1.05 + 0.07;
          addOrnament(new THREE.Vector3(Math.cos(ang) * rad, yy, Math.sin(ang) * rad));
        }
      }, 1200);
    }
    if (Q.get('open') !== null) { setTimeout(function () { openPhoto(parseInt(Q.get('open'), 10) || 0); }, 1500); }
    if (Q.get('fin') === '1') { setTimeout(function () { finale(); }, 1500); }
    if (Q.get('sw') !== null && Q.get('sw') !== undefined) { sweepHold = Math.max(0, Math.min(1, parseFloat(Q.get('sw')) || 0)); }
    if (Q.get('allseen') === '1') { setTimeout(function () { for (var i = 0; i < PHOTOS.length; i++) openPhoto(i); closePhoto(); }, 1500); }
  }

  /* ---- 启动 ---- */
  buildPhotos();
  placeCamera();
  loop();

  window.addEventListener('resize', function () {
    ASP = window.innerWidth / window.innerHeight;
    NARROW = ASP < 0.78;
    camera.aspect = ASP;
    camera.fov = NARROW ? 54 : (isMobile ? 52 : 46);
    camera.updateProjectionMatrix();
    var want = (isMobile ? 19.5 : 16.5) + (NARROW ? Math.min(9, Math.max(0, (0.78 - ASP) * 14)) : 0);
    if (cam.distT < want) cam.distT = want;
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) Audio.stop();
    else if (started && soundOn) Audio.resume();
  });

  window.__gift = { openPhoto: openPhoto, burst: burst, finale: finale, scene: scene, camera: camera };
})();
