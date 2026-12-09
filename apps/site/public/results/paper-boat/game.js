/*
 * Paper Boat — a small vanilla JS canvas game.
 * Play area: 420 x 640 logical pixels. Steer with ArrowLeft/ArrowRight, A/D,
 * mouse or touch. High scores live in localStorage under
 * "paper-boat-highscores" as [{ name, score }] (top five).
 */
(() => {
  'use strict';

  // ---------- tuning ----------

  const WIDTH = 420;
  const HEIGHT = 640;
  const BACKING_SCALE = 2;

  const STORAGE_KEY = 'paper-boat-highscores';
  const LEVELS = [
    { number: 1, at: 0, speed: 2.0, note: '' },
    { number: 2, at: 300, speed: 3.0, note: 'The current quickens' },
    { number: 3, at: 800, speed: 4.2, note: 'White water ahead' }
  ];

  const BOAT_Y = HEIGHT - 92;
  const BOAT_SIZE = 66;
  const BOAT_MIN_X = 62;
  const BOAT_MAX_X = WIDTH - 62;
  const BOAT_RADIUS = 15;
  const BOAT_SPEED = 7.4;

  const ASSET_PATHS = {
    river: 'assets/river.svg',
    boat: 'assets/boat.svg',
    rock1: 'assets/rock1.svg',
    rock2: 'assets/rock2.svg',
    rock3: 'assets/rock3.svg'
  };

  // ---------- dom ----------

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  canvas.width = WIDTH * BACKING_SCALE;
  canvas.height = HEIGHT * BACKING_SCALE;
  ctx.scale(BACKING_SCALE, BACKING_SCALE);

  const scoreEl = document.getElementById('score');
  const levelEl = document.getElementById('level');
  const speedEl = document.getElementById('speed');
  const startOverlay = document.getElementById('start-overlay');
  const startButton = document.getElementById('start-btn');
  const gameoverOverlay = document.getElementById('gameover-overlay');
  const finalScoreEl = document.getElementById('final-score');
  const scoreVerdictEl = document.getElementById('score-verdict');
  const scoreForm = document.getElementById('score-form');
  const initialsInput = document.getElementById('initials');
  const saveButton = document.getElementById('save-score');
  const highscoreList = document.getElementById('highscore-list');
  const againButton = document.getElementById('again-btn');
  const levelBanner = document.getElementById('level-banner');
  const levelBannerNumber = document.getElementById('level-banner-number');
  const levelBannerSub = document.getElementById('level-banner-sub');
  const liveRegion = document.getElementById('live-region');

  // ---------- assets (fallbacks are drawn if a file is missing) ----------

  const images = {};
  for (const [name, src] of Object.entries(ASSET_PATHS)) {
    const image = new Image();
    image.decoding = 'async';
    image.src = src;
    images[name] = image;
  }

  // ---------- state ----------

  const game = {
    phase: 'start', // start | playing | over
    score: 0,
    level: 1,
    speed: LEVELS[0].speed,
    riverOffset: 0,
    spawnIn: 260,
    rocks: [],
    lastScore: 0,
    pendingScore: false,
    scoreSaved: true,
    bannerTimer: 0,
    focusTimer: 0
  };

  const boat = { x: WIDTH / 2, tilt: 0 };
  const keys = { left: false, right: false };
  let pointerTarget = null;
  let activePointerId = null;
  let lastFrame = 0;
  let highScores = loadHighScores();

  // ---------- helpers ----------

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function randomBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function imageReady(image) {
    return Boolean(image && image.complete && image.naturalWidth > 0);
  }

  function levelForScore(value) {
    if (value >= LEVELS[2].at) return 3;
    if (value >= LEVELS[1].at) return 2;
    return 1;
  }

  function cleanInitials(value) {
    return value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
  }

  function isTypingTarget(target) {
    return Boolean(target && target.closest && target.closest('input, textarea, [contenteditable="true"]'));
  }

  // ---------- high scores ----------

  function loadHighScores() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((entry) =>
          entry &&
          typeof entry.name === 'string' &&
          typeof entry.score === 'number' &&
          Number.isFinite(entry.score) &&
          entry.score >= 0
        )
        .map((entry) => ({
          name: cleanInitials(entry.name) || 'YOU',
          score: Math.floor(entry.score)
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 5);
    } catch (error) {
      return [];
    }
  }

  function persistHighScores() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(highScores));
    } catch (error) {
      // Storage can be unavailable; the log still works for this visit.
    }
  }

  function qualifiesForBoard(value) {
    if (value <= 0) return false;
    if (highScores.length < 5) return true;
    return value > highScores[highScores.length - 1].score;
  }

  function renderHighScores(highlightEntry) {
    highscoreList.replaceChildren();

    for (let index = 0; index < 5; index += 1) {
      const entry = highScores[index];
      const row = document.createElement('li');
      const rank = document.createElement('span');
      const name = document.createElement('span');
      const score = document.createElement('span');

      rank.className = 'hs-rank';
      name.className = 'hs-name';
      score.className = 'hs-score';
      rank.textContent = String(index + 1).padStart(2, '0');

      if (entry) {
        name.textContent = entry.name;
        score.textContent = String(entry.score);
        if (entry === highlightEntry) row.classList.add('is-new');
      } else {
        row.classList.add('is-empty');
        name.textContent = '—';
        score.textContent = '···';
      }

      row.append(rank, name, score);
      highscoreList.append(row);
    }
  }

  // ---------- hud and banner ----------

  function updateHud() {
    scoreEl.textContent = String(game.score);
    levelEl.textContent = String(game.level);
    speedEl.textContent = game.speed.toFixed(1);
  }

  function bumpScore() {
    scoreEl.classList.remove('bump');
    void scoreEl.offsetWidth;
    scoreEl.classList.add('bump');
  }

  function hideLevelBanner() {
    window.clearTimeout(game.bannerTimer);
    game.bannerTimer = 0;
    levelBanner.classList.remove('is-on');
    levelBanner.hidden = true;
  }

  function showLevelBanner(level) {
    const info = LEVELS[level - 1];
    levelBannerNumber.textContent = String(level);
    levelBannerSub.textContent = info.note;

    window.clearTimeout(game.bannerTimer);
    levelBanner.hidden = false;
    levelBanner.classList.remove('is-on');
    void levelBanner.offsetWidth;
    levelBanner.classList.add('is-on');
    game.bannerTimer = window.setTimeout(hideLevelBanner, 1800);

    liveRegion.textContent = `Level ${level}. ${info.note}.`;
  }

  // ---------- game flow ----------

  function startGame() {
    window.clearTimeout(game.bannerTimer);
    window.clearTimeout(game.focusTimer);
    hideLevelBanner();

    startOverlay.hidden = true;
    gameoverOverlay.hidden = true;
    scoreForm.hidden = true;

    game.phase = 'playing';
    game.score = 0;
    game.level = 1;
    game.speed = LEVELS[0].speed;
    game.spawnIn = 260;
    game.rocks = [];
    game.lastScore = 0;
    game.pendingScore = false;
    game.scoreSaved = true;

    boat.x = WIDTH / 2;
    boat.tilt = 0;
    pointerTarget = null;
    activePointerId = null;
    resetKeys();

    initialsInput.value = '';
    saveButton.disabled = true;
    scoreEl.classList.remove('bump');
    updateHud();
    liveRegion.textContent = 'Level 1. Steer between the rocks.';

    canvas.focus({ preventScroll: true });
  }

  function endRun() {
    if (game.phase !== 'playing') return;

    game.phase = 'over';
    game.lastScore = game.score;
    finalScoreEl.textContent = String(game.score);

    const qualifies = qualifiesForBoard(game.score);
    game.pendingScore = qualifies;
    game.scoreSaved = !qualifies;

    initialsInput.value = '';
    saveButton.disabled = true;
    scoreForm.hidden = !qualifies;

    if (qualifies) {
      scoreVerdictEl.textContent = 'A top-five run! Sign the river log.';
    } else if (game.score === 0) {
      scoreVerdictEl.textContent = 'Straight into the rocks. Try the far side.';
    } else {
      scoreVerdictEl.textContent = 'No top-five finish this time.';
    }

    hideLevelBanner();
    renderHighScores();
    gameoverOverlay.hidden = false;
    gameoverOverlay.scrollTop = 0;
    liveRegion.textContent = `Run over. Final score ${game.score}.`;

    window.clearTimeout(game.focusTimer);
    const finePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
    game.focusTimer = window.setTimeout(() => {
      if (game.phase !== 'over') return;
      if (qualifies && finePointer) {
        initialsInput.focus({ preventScroll: true });
      } else {
        againButton.focus({ preventScroll: true });
      }
    }, 120);
  }

  function savePendingScore(allowFallback) {
    if (!game.pendingScore || game.scoreSaved) return false;

    let name = cleanInitials(initialsInput.value);
    if (name.length !== 3) {
      if (!allowFallback) {
        scoreVerdictEl.textContent = 'Enter 3 letters to save, or press Play again to log it as YOU.';
        liveRegion.textContent = 'Enter 3 letters to save your score.';
        initialsInput.classList.add('shake');
        return false;
      }
      name = 'YOU';
    }

    const entry = { name, score: game.lastScore };
    highScores.push(entry);
    highScores.sort((a, b) => b.score - a.score);
    highScores = highScores.slice(0, 5);
    persistHighScores();

    game.pendingScore = false;
    game.scoreSaved = true;
    scoreForm.hidden = true;
    saveButton.disabled = true;

    renderHighScores(entry);
    scoreVerdictEl.textContent = `Logged as ${name}.`;
    liveRegion.textContent = `Score saved for ${name}.`;
    againButton.focus({ preventScroll: true });
    return true;
  }

  function playAgain() {
    if (game.phase !== 'over') return;
    if (game.pendingScore && !game.scoreSaved) savePendingScore(true);
    startGame();
  }

  function passRock() {
    game.score += 10;
    bumpScore();

    const nextLevel = levelForScore(game.score);
    if (nextLevel > game.level) {
      game.level = nextLevel;
      game.speed = LEVELS[nextLevel - 1].speed;
      showLevelBanner(nextLevel);
    }

    updateHud();
  }

  // ---------- input ----------

  function resetKeys() {
    keys.left = false;
    keys.right = false;
  }

  function onKeyDown(event) {
    if (isTypingTarget(event.target)) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;

    const isLeft = event.code === 'ArrowLeft' || event.code === 'KeyA';
    const isRight = event.code === 'ArrowRight' || event.code === 'KeyD';
    if (!isLeft && !isRight) return;

    if (isLeft) keys.left = true;
    if (isRight) keys.right = true;
    pointerTarget = null;

    if (game.phase === 'playing') event.preventDefault();
  }

  function onKeyUp(event) {
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') keys.left = false;
    if (event.code === 'ArrowRight' || event.code === 'KeyD') keys.right = false;
  }

  function pointBoat(event) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const x = ((event.clientX - rect.left) / rect.width) * WIDTH;
    pointerTarget = clamp(x, BOAT_MIN_X, BOAT_MAX_X);
  }

  function onPointerDown(event) {
    if (game.phase !== 'playing') return;

    if (event.pointerType === 'mouse') {
      pointBoat(event);
    } else {
      activePointerId = event.pointerId;
      if (canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId);
      pointBoat(event);
    }

    canvas.focus({ preventScroll: true });
    event.preventDefault();
  }

  function onPointerMove(event) {
    if (game.phase !== 'playing') return;
    if (event.pointerType === 'mouse' || event.pointerId === activePointerId) {
      pointBoat(event);
      if (event.pointerType !== 'mouse') event.preventDefault();
    }
  }

  function onPointerUp(event) {
    if (event.pointerId === activePointerId) activePointerId = null;
  }

  function onPointerLeave(event) {
    if (event.pointerType === 'mouse') pointerTarget = null;
  }

  // ---------- update ----------

  function update(dt) {
    if (game.phase === 'start') {
      game.riverOffset = (game.riverOffset + 1.3 * dt) % HEIGHT;
      return;
    }
    if (game.phase !== 'playing') return;

    game.riverOffset = (game.riverOffset + game.speed * dt) % HEIGHT;
    updateBoat(dt);

    const travel = game.speed * dt;
    game.spawnIn -= travel;
    if (game.spawnIn <= 0) {
      spawnRock();
      game.spawnIn = randomBetween(210, 320) + (game.level - 1) * 24;
    }

    for (const rock of game.rocks) {
      rock.y += travel;
      if (!rock.passed && rock.y - rock.size / 2 > HEIGHT) {
        rock.passed = true;
        passRock();
      }
    }

    for (const rock of game.rocks) {
      if (hitsBoat(rock)) {
        endRun();
        break;
      }
    }

    if (game.phase === 'playing') {
      game.rocks = game.rocks.filter((rock) => rock.y - rock.size / 2 < HEIGHT + 80);
    }
  }

  function updateBoat(dt) {
    const previousX = boat.x;
    const direction = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);

    if (direction !== 0) {
      boat.x += direction * BOAT_SPEED * dt;
    } else if (pointerTarget !== null) {
      const easing = 1 - Math.pow(0.72, dt);
      boat.x += (pointerTarget - boat.x) * easing;
    }

    boat.x = clamp(boat.x, BOAT_MIN_X, BOAT_MAX_X);

    const velocity = (boat.x - previousX) / Math.max(dt, 0.01);
    const targetTilt = clamp(velocity * 0.02, -0.16, 0.16);
    boat.tilt += (targetTilt - boat.tilt) * (1 - Math.pow(0.8, dt));
  }

  function spawnRock() {
    const size = randomBetween(46, 58);
    const half = size / 2;
    game.rocks.push({
      x: randomBetween(30 + half + 8, WIDTH - 30 - half - 8),
      y: -half - 12,
      size,
      type: `rock${1 + Math.floor(Math.random() * 3)}`,
      rotation: randomBetween(-0.18, 0.18),
      passed: false
    });
  }

  function hitsBoat(rock) {
    const dx = rock.x - boat.x;
    const dy = rock.y - (BOAT_Y + 4);
    const radius = BOAT_RADIUS + rock.size * 0.33;
    return dx * dx + dy * dy <= radius * radius;
  }

  // ---------- drawing ----------

  function draw(now) {
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    drawRiver();
    drawRipples(now);
    for (const rock of game.rocks) drawRock(rock);
    drawBoat(now);
  }

  function drawRiver() {
    const riverImage = images.river;
    const offset = game.riverOffset % HEIGHT;

    if (imageReady(riverImage)) {
      ctx.drawImage(riverImage, 0, offset, WIDTH, HEIGHT);
      ctx.drawImage(riverImage, 0, offset - HEIGHT, WIDTH, HEIGHT);
      return;
    }

    // Plain fallback if river.svg is not available.
    ctx.fillStyle = '#2f7fa4';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.strokeStyle = 'rgba(200, 235, 246, 0.22)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i += 1) {
      const y = ((i * 103 + offset * 1.3) % (HEIGHT + 100)) - 50;
      const x = 70 + ((i * 53) % 280);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 18, y - 4, x + 38, y);
      ctx.stroke();
    }

    ctx.fillStyle = '#2c4a3a';
    ctx.fillRect(0, 0, 30, HEIGHT);
    ctx.fillRect(WIDTH - 30, 0, 30, HEIGHT);
    ctx.fillStyle = '#78905f';
    ctx.fillRect(29, 0, 2, HEIGHT);
    ctx.fillRect(WIDTH - 31, 0, 2, HEIGHT);
  }

  function drawRock(rock) {
    const half = rock.size / 2;
    const rockImage = images[rock.type];

    ctx.save();
    ctx.translate(rock.x, rock.y);
    ctx.rotate(rock.rotation);
    if (imageReady(rockImage)) {
      ctx.drawImage(rockImage, -half, -half, rock.size, rock.size);
    } else {
      drawFallbackRock(half);
    }
    ctx.restore();
  }

  function drawFallbackRock(half) {
    ctx.fillStyle = 'rgba(9, 36, 47, 0.22)';
    ctx.beginPath();
    ctx.ellipse(2, half * 0.62, half * 0.72, half * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#818b8d';
    ctx.strokeStyle = '#4b565b';
    ctx.lineWidth = Math.max(1.2, half * 0.08);
    ctx.beginPath();
    ctx.moveTo(-half * 0.72, half * 0.22);
    ctx.lineTo(-half * 0.5, -half * 0.48);
    ctx.lineTo(0, -half * 0.8);
    ctx.lineTo(half * 0.58, -half * 0.38);
    ctx.lineTo(half * 0.72, half * 0.38);
    ctx.lineTo(half * 0.22, half * 0.76);
    ctx.lineTo(-half * 0.45, half * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(221, 229, 226, 0.5)';
    ctx.beginPath();
    ctx.moveTo(-half * 0.5, -half * 0.36);
    ctx.lineTo(0, -half * 0.72);
    ctx.lineTo(half * 0.3, -half * 0.36);
    ctx.lineTo(-half * 0.16, -half * 0.1);
    ctx.closePath();
    ctx.fill();
  }

  function drawBoat(now) {
    const bob = game.phase === 'over' ? 0 : Math.sin(now / 520) * 2;
    const sway = game.phase === 'over' ? 0 : Math.sin(now / 980) * 0.012;
    const boatImage = images.boat;

    ctx.save();
    ctx.translate(boat.x, BOAT_Y + bob);
    ctx.rotate(boat.tilt + sway);
    if (imageReady(boatImage)) {
      ctx.drawImage(boatImage, -BOAT_SIZE / 2, -BOAT_SIZE / 2, BOAT_SIZE, BOAT_SIZE);
    } else {
      drawFallbackBoat();
    }
    ctx.restore();
  }

  function drawFallbackBoat() {
    ctx.fillStyle = 'rgba(9, 36, 47, 0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 24, 26, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fbf5e7';
    ctx.strokeStyle = '#c9bca0';
    ctx.lineWidth = 1.2;

    ctx.beginPath();
    ctx.moveTo(0, -30);
    ctx.lineTo(20, -2);
    ctx.lineTo(0, 4);
    ctx.lineTo(-20, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-31, 2);
    ctx.quadraticCurveTo(0, 10, 31, 2);
    ctx.lineTo(20, 22);
    ctx.quadraticCurveTo(0, 28, -20, 22);
    ctx.closePath();
    ctx.fillStyle = '#f2ead7';
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#cfc3a8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -30);
    ctx.lineTo(0, 4);
    ctx.moveTo(-31, 3);
    ctx.quadraticCurveTo(0, 11, 31, 3);
    ctx.moveTo(0, 8);
    ctx.lineTo(0, 24);
    ctx.stroke();
  }

  function drawRipples(now) {
    const bob = game.phase === 'over' ? 0 : Math.sin(now / 520) * 2;

    ctx.save();
    ctx.translate(boat.x, BOAT_Y + bob + 20);
    ctx.strokeStyle = 'rgba(221, 246, 252, 0.55)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 2; i += 1) {
      const progress = ((now / 1500) + i * 0.5) % 1;
      ctx.globalAlpha = (1 - progress) * 0.32;
      ctx.beginPath();
      ctx.ellipse(0, progress * 3, 21 + progress * 22, 3.5 + progress * 1.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- loop ----------

  function onWindowBlur() {
    resetKeys();
    pointerTarget = null;
    activePointerId = null;
  }

  function frame(timestamp) {
    if (lastFrame === 0) lastFrame = timestamp;
    const dt = clamp((timestamp - lastFrame) / (1000 / 60), 0.2, 2.5);
    lastFrame = timestamp;

    update(dt);
    draw(timestamp);
    window.requestAnimationFrame(frame);
  }

  // ---------- wiring ----------

  scoreEl.addEventListener('animationend', () => scoreEl.classList.remove('bump'));
  startButton.addEventListener('click', startGame);
  againButton.addEventListener('click', playAgain);

  scoreForm.addEventListener('submit', (event) => {
    event.preventDefault();
    savePendingScore(false);
  });

  initialsInput.addEventListener('input', () => {
    const cleaned = cleanInitials(initialsInput.value);
    if (initialsInput.value !== cleaned) initialsInput.value = cleaned;
    saveButton.disabled = cleaned.length !== 3;
  });

  initialsInput.addEventListener('focus', () => initialsInput.select());

  initialsInput.addEventListener('animationend', () =>
    initialsInput.classList.remove('shake')
  );

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetKeys();
  });

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onPointerLeave);

  renderHighScores();
  updateHud();
  startButton.focus({ preventScroll: true });
  window.requestAnimationFrame(frame);
})();
