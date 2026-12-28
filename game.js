(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const levelEl = document.getElementById("levelValue");
  const nodesEl = document.getElementById("nodesValue");
  const scoreEl = document.getElementById("scoreValue");
  const timeEl = document.getElementById("timeValue");
  const stealthEl = document.getElementById("stealthValue");
  const bestEl = document.getElementById("bestValue");

  const overlay = document.getElementById("overlay");
  const menuPanel = document.getElementById("menuPanel");
  const instructionsPanel = document.getElementById("instructionsPanel");
  const statusPanel = document.getElementById("statusPanel");
  const statusEyebrow = document.getElementById("statusEyebrow");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayMessage = document.getElementById("overlayMessage");
  const actionBtn = document.getElementById("actionBtn");
  const playBtn = document.getElementById("playBtn");
  const instructionsBtn = document.getElementById("instructionsBtn");
  const backToMenuBtn = document.getElementById("backToMenuBtn");
  const statusRestartBtn = document.getElementById("statusRestartBtn");
  const statusMenuBtn = document.getElementById("statusMenuBtn");
  const levelButtons = Array.from(document.querySelectorAll(".level-btn"));
  const restartBtn = document.getElementById("restartBtn");

  const BEST_KEY = "cyber_maze_best_score";

  // Zero-dependency Web Audio API cyber sound synthesizer
  let audioCtx = null;
  function getAudioCtx() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }

  function playTone(freq, endFreq, duration, type = "sine", volume = 0.08, delay = 0) {
    const ctxAudio = getAudioCtx();
    if (!ctxAudio) return;
    const now = ctxAudio.currentTime + delay;
    const osc = ctxAudio.createOscillator();
    const gain = ctxAudio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctxAudio.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function playSound(kind) {
    if (kind === "collect") {
      playTone(620, 1180, 0.14, "triangle", 0.09);
      playTone(880, 1520, 0.12, "sine", 0.05, 0.05);
    } else if (kind === "alert") {
      playTone(320, 220, 0.1, "sawtooth", 0.045);
    } else if (kind === "bump") {
      playTone(130, 65, 0.06, "square", 0.03);
    } else if (kind === "win") {
      playTone(523, 523, 0.12, "triangle", 0.08, 0);
      playTone(659, 659, 0.12, "triangle", 0.08, 0.09);
      playTone(784, 784, 0.14, "triangle", 0.08, 0.18);
      playTone(1047, 1180, 0.28, "sine", 0.09, 0.28);
    } else if (kind === "lose") {
      playTone(280, 120, 0.24, "sawtooth", 0.09, 0);
      playTone(180, 60, 0.32, "sawtooth", 0.08, 0.16);
    }
  }

  const COLORS = {
    bg: "#040916",
    bgDeep: "#071128",
    gridLine: "rgba(30, 107, 255, 0.11)",
    gridAccent: "rgba(168, 85, 247, 0.10)",
    pathway: "rgba(30, 107, 255, 0.18)",
    pathwayGlow: "rgba(0, 229, 255, 0.14)",
    wall: "#0f213b",
    wallEdge: "#00e5ff",
    wallPurple: "rgba(168, 85, 247, 0.35)",
    player: "#00e5ff",
    playerCore: "#e6faff",
    node: "#c084fc",
    nodeCore: "#f5e8ff",
    exitLocked: "#5b6f92",
    exitOpen: "#39ff88",
    drone: "#ff4d2e",
    droneCore: "#ffae00",
    droneScan: "rgba(255, 77, 46, 0.16)",
    droneScanEdge: "rgba(255, 138, 0, 0.52)",
  };

  const state = {
    mode: "menu", // menu | instructions | playing | level_clear | game_over
    selectedLevel: 1,
    level: 1,
    score: 0,
    best: Number(localStorage.getItem(BEST_KEY) || 0),
    elapsedMs: 0,
    remainingMs: 60000,
    cols: 11,
    rows: 11,
    cellSize: 60,
    mazePadding: 14,
    boardSize: 720,
    grid: [],
    entrance: { x: 0, y: 0 },
    player: { x: 0, y: 0, renderX: 0, renderY: 0, facing: 0 },
    trail: [],
    exit: { x: 0, y: 0 },
    nodes: [],
    collected: 0,
    stealthStatus: "stealth", // stealth | caution | detected
    drones: [],
    lasers: [],
    barriers: [],
    particles: [],
    floatingTexts: [],
    lastTime: 0,
    moveCooldown: 0,
    heldKeys: new Set(),
    pulse: 0,
  };

  bestEl.textContent = String(state.best);

  function createCell(x, y) {
    return {
      x,
      y,
      walls: { top: true, right: true, bottom: true, left: true },
      visited: false,
    };
  }

  function generateMaze(cols, rows) {
    const grid = [];
    for (let y = 0; y < rows; y++) {
      const row = [];
      for (let x = 0; x < cols; x++) {
        row.push(createCell(x, y));
      }
      grid.push(row);
    }

    const stack = [];
    const start = grid[0][0];
    start.visited = true;
    stack.push(start);

    while (stack.length > 0) {
      const current = stack[stack.length - 1];
      const neighbors = [];
      const { x, y } = current;

      if (y > 0 && !grid[y - 1][x].visited) neighbors.push({ cell: grid[y - 1][x], dir: "top" });
      if (x < cols - 1 && !grid[y][x + 1].visited) neighbors.push({ cell: grid[y][x + 1], dir: "right" });
      if (y < rows - 1 && !grid[y + 1][x].visited) neighbors.push({ cell: grid[y + 1][x], dir: "bottom" });
      if (x > 0 && !grid[y][x - 1].visited) neighbors.push({ cell: grid[y][x - 1], dir: "left" });

      if (neighbors.length === 0) {
        stack.pop();
        continue;
      }

      const pick = neighbors[Math.floor(Math.random() * neighbors.length)];
      const next = pick.cell;

      if (pick.dir === "top") {
        current.walls.top = false;
        next.walls.bottom = false;
      } else if (pick.dir === "right") {
        current.walls.right = false;
        next.walls.left = false;
      } else if (pick.dir === "bottom") {
        current.walls.bottom = false;
        next.walls.top = false;
      } else if (pick.dir === "left") {
        current.walls.left = false;
        next.walls.right = false;
      }

      next.visited = true;
      stack.push(next);
    }

    // Add extra interconnected pathways (loops) while preserving dead ends
    const extraOpenings = Math.max(2, Math.floor(cols * rows * 0.08));
    let opened = 0;
    let attempts = 0;
    while (opened < extraOpenings && attempts < extraOpenings * 12) {
      attempts++;
      const x = Math.floor(Math.random() * (cols - 2)) + 1;
      const y = Math.floor(Math.random() * (rows - 2)) + 1;
      const cell = grid[y][x];
      const horizontal = Math.random() < 0.5;
      if (horizontal && cell.walls.right && x < cols - 1) {
        cell.walls.right = false;
        grid[y][x + 1].walls.left = false;
        opened++;
      } else if (!horizontal && cell.walls.bottom && y < rows - 1) {
        cell.walls.bottom = false;
        grid[y + 1][x].walls.top = false;
        opened++;
      }
    }

    return grid;
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const cssSize = Math.max(240, Math.floor(Math.min(rect.width, rect.height) || 720));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(cssSize * dpr);
    canvas.height = Math.floor(cssSize * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    state.boardSize = cssSize;
    state.mazePadding = Math.max(10, Math.floor(cssSize * 0.025));
    state.cellSize = (cssSize - state.mazePadding * 2) / state.cols;
  }

  function setupLevel(level) {
    state.level = level;
    const size = level === 1 ? 9 : Math.min(19, 9 + level * 2);
    state.cols = size;
    state.rows = size;
    resizeCanvas();
    state.grid = generateMaze(state.cols, state.rows);
    state.entrance = { x: 0, y: 0 };
    state.player = { x: 0, y: 0, renderX: 0, renderY: 0, facing: 0 };
    state.trail = [];
    state.exit = { x: state.cols - 1, y: state.rows - 1 };
    state.particles = [];
    state.floatingTexts = [];
    state.collected = 0;
    state.remainingMs = (60 + (level - 1) * 15) * 1000;

    // Place data nodes randomly on open cells excluding start & exit
    const nodeCount = Math.min(16, 4 + level * 2);
    const chosen = new Set(["0,0", `${state.exit.x},${state.exit.y}`]);
    state.nodes = [];

    let guard = 0;
    while (state.nodes.length < nodeCount && guard < 500) {
      guard++;
      const x = Math.floor(Math.random() * state.cols);
      const y = Math.floor(Math.random() * state.rows);
      const key = `${x},${y}`;
      if (!chosen.has(key)) {
        chosen.add(key);
        state.nodes.push({ x, y, collected: false });
      }
    }

    // Spawn red/orange scanning bots on patrol pathways
    // Level 1 tutorial: 1 slower bot placed away from the entrance
    state.drones = [];
    const droneCount = level === 1 ? 1 : Math.min(4, level);
    for (let i = 0; i < droneCount; i++) {
      const startX = level === 1
        ? Math.floor(state.cols * 0.65)
        : Math.max(2, Math.floor((state.cols - 1) * ((i + 1) / (droneCount + 1))));
      const startY = level === 1
        ? Math.floor(state.rows * 0.45)
        : Math.max(2, Math.floor(Math.random() * (state.rows - 2)) + 1);
      state.drones.push({
        x: startX,
        y: startY,
        renderX: startX,
        renderY: startY,
        timer: 0,
        interval: level === 1 ? 0.78 : Math.max(0.32, 0.64 - level * 0.045),
        lastDir: null,
        scanAngle: Math.random() * Math.PI * 2,
        scanDir: i % 2 === 0 ? 1 : -1,
        flipTimer: 2 + Math.random() * 2,
        patrolMode: i % 2 === 0 ? "sweep" : "track",
      });
    }

    // Spawn rotating laser scanners (Sector 2+)
    state.lasers = [];
    const laserCount = level >= 2 ? Math.min(3, level - 1) : 0;
    for (let i = 0; i < laserCount; i++) {
      const lx = Math.max(2, Math.min(state.cols - 3, Math.floor((state.cols * (i + 1)) / (laserCount + 1))));
      const ly = Math.max(2, Math.min(state.rows - 3, Math.floor(state.rows * (i % 2 === 0 ? 0.35 : 0.65))));
      state.lasers.push({
        x: lx,
        y: ly,
        angle: Math.random() * Math.PI * 2,
        speed: (i % 2 === 0 ? 1 : -1) * (1.2 + level * 0.15),
      });
    }

    // Spawn timed security barriers (Sector 2+)
    state.barriers = [];
    const barrierCount = level >= 2 ? Math.min(4, level) : 0;
    for (let i = 0; i < barrierCount; i++) {
      const bx = Math.max(1, Math.min(state.cols - 2, Math.floor(Math.random() * (state.cols - 2)) + 1));
      const by = Math.max(1, Math.min(state.rows - 2, Math.floor(Math.random() * (state.rows - 2)) + 1));
      if ((bx === 0 && by === 0) || (bx === state.exit.x && by === state.exit.y)) continue;
      state.barriers.push({
        x: bx,
        y: by,
        timer: i * 0.9,
        cycle: 3.4, // 1.7s active, 1.7s open
        active: false,
      });
    }

    updateHud();
  }

  function updateHud() {
    levelEl.textContent = String(state.level);
    nodesEl.textContent = `${state.collected}/${state.nodes.length}`;
    scoreEl.textContent = String(state.score);
    bestEl.textContent = String(state.best);

    const totalSec = Math.max(0, Math.ceil(state.remainingMs / 1000));
    const min = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const sec = String(totalSec % 60).padStart(2, "0");
    timeEl.textContent = `${min}:${sec}`;
    timeEl.style.color = totalSec <= 15 ? "#ff4d2e" : totalSec <= 25 ? "#ffb800" : "";

    if (stealthEl) {
      stealthEl.textContent = state.stealthStatus.toUpperCase();
      stealthEl.className = `value status-${state.stealthStatus}`;
    }
  }

  function showPanel(panel) {
    menuPanel.classList.toggle("hidden", panel !== "menu");
    instructionsPanel.classList.toggle("hidden", panel !== "instructions");
    statusPanel.classList.toggle("hidden", panel !== "status");
    overlay.classList.add("visible");
  }

  function showMenu() {
    state.mode = "menu";
    state.heldKeys.clear();
    setupLevel(state.selectedLevel);
    showPanel("menu");
  }

  function showOverlay(title, message, buttonLabel, mode) {
    state.mode = mode;
    statusEyebrow.textContent = mode === "level_clear" ? "ACCESS GRANTED" : "SYSTEM ALERT";
    overlayTitle.textContent = title;
    overlayMessage.textContent = message;
    actionBtn.textContent = buttonLabel;
    statusRestartBtn.style.display = mode === "level_clear" ? "" : "none";
    showPanel("status");
  }

  function hideOverlay() {
    overlay.classList.remove("visible");
    state.mode = "playing";
  }

  function startNewRun(startLevel = state.selectedLevel) {
    state.score = 0;
    state.elapsedMs = 0;
    state.stealthStatus = "stealth";
    state.heldKeys.clear();
    setupLevel(startLevel);
    hideOverlay();
  }

  function nextLevel() {
    state.heldKeys.clear();
    setupLevel(state.level + 1);
    hideOverlay();
  }

  function saveBest() {
    if (state.score > state.best) {
      state.best = state.score;
      localStorage.setItem(BEST_KEY, String(state.best));
    }
  }

  function spawnParticles(cellX, cellY, color, count = 12) {
    const pad = state.mazePadding;
    const cx = pad + (cellX + 0.5) * state.cellSize;
    const cy = pad + (cellY + 0.5) * state.cellSize;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 35 + Math.random() * 90;
      state.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        size: 2 + Math.random() * 2.5,
        color,
      });
    }
  }

  function canMove(x, y, dir) {
    if (x < 0 || y < 0 || x >= state.cols || y >= state.rows) return false;
    const cell = state.grid[y]?.[x];
    if (!cell || cell.walls[dir]) return false;

    const nextX = x + (dir === "right" ? 1 : dir === "left" ? -1 : 0);
    const nextY = y + (dir === "bottom" ? 1 : dir === "top" ? -1 : 0);
    if (nextX < 0 || nextY < 0 || nextX >= state.cols || nextY >= state.rows) return false;

    const opposite = { top: "bottom", bottom: "top", left: "right", right: "left" };
    const nextCell = state.grid[nextY]?.[nextX];
    if (!nextCell || nextCell.walls[opposite[dir]]) return false;

    return true;
  }

  function tryMovePlayer(dir) {
    if (state.mode !== "playing") return;
    if (dir === "top") state.player.facing = -Math.PI / 2;
    if (dir === "right") state.player.facing = 0;
    if (dir === "bottom") state.player.facing = Math.PI / 2;
    if (dir === "left") state.player.facing = Math.PI;
    if (!canMove(state.player.x, state.player.y, dir)) {
      // Subtle blocked-wall spark feedback
      playSound("bump");
      const offsetX = dir === "right" ? 0.42 : dir === "left" ? -0.42 : 0;
      const offsetY = dir === "bottom" ? 0.42 : dir === "top" ? -0.42 : 0;
      spawnParticles(state.player.x + offsetX, state.player.y + offsetY, "rgba(0, 229, 255, 0.85)", 4);
      return;
    }

    // Record glowing motion trail position
    state.trail.push({ x: state.player.renderX, y: state.player.renderY, life: 0.28 });
    if (state.trail.length > 10) state.trail.shift();

    if (dir === "top") state.player.y -= 1;
    if (dir === "right") state.player.x += 1;
    if (dir === "bottom") state.player.y += 1;
    if (dir === "left") state.player.x -= 1;

    // Collect data packets
    for (const node of state.nodes) {
      if (!node.collected && node.x === state.player.x && node.y === state.player.y) {
        node.collected = true;
        state.collected += 1;
        const points = 100 * state.level;
        state.score += points;
        spawnParticles(node.x, node.y, COLORS.node, 14);
        playSound("collect");
        state.floatingTexts.push({
          x: state.mazePadding + (node.x + 0.5) * state.cellSize,
          y: state.mazePadding + (node.y + 0.35) * state.cellSize,
          text: `+${points}`,
          life: 0.75,
          maxLife: 0.75,
          color: "#e8b4ff",
        });
        saveBest();
        updateHud();
      }
    }

    // Check exit
    const allCollected = state.collected === state.nodes.length;
    if (allCollected && state.player.x === state.exit.x && state.player.y === state.exit.y) {
      state.score += 250 * state.level;
      saveBest();
      spawnParticles(state.exit.x, state.exit.y, COLORS.exitOpen, 22);
      playSound("win");
      updateHud();
      const clearSec = Math.floor(state.elapsedMs / 1000);
      const clearMin = String(Math.floor(clearSec / 60)).padStart(2, "0");
      const clearRemSec = String(clearSec % 60).padStart(2, "0");
      showOverlay(
        `SECTOR ${state.level} CLEARED`,
        `Exit portal breached! Score: ${state.score} · Time: ${clearMin}:${clearRemSec}. Ready for Sector ${state.level + 1}?`,
        "NEXT SECTOR",
        "level_clear"
      );
    }

    checkDroneCollision();
  }

  function getDroneProximity(drone) {
    const dx = state.player.x - drone.x;
    const dy = state.player.y - drone.y;
    return Math.abs(dx) + Math.abs(dy);
  }

  function isPlayerInScanRange(drone) {
    const dx = state.player.x - drone.x;
    const dy = state.player.y - drone.y;
    const dist = Math.abs(dx) + Math.abs(dy);
    if (dist === 0) return true;
    // Detect within 1 adjacent open corridor tile (clear line of sight)
    if (dist === 1) {
      if (dx === 1 && canMove(drone.x, drone.y, "right")) return true;
      if (dx === -1 && canMove(drone.x, drone.y, "left")) return true;
      if (dy === 1 && canMove(drone.x, drone.y, "bottom")) return true;
      if (dy === -1 && canMove(drone.x, drone.y, "top")) return true;
    }
    return false;
  }

  function checkDroneCollision() {
    if (state.mode !== "playing") return;
    let caution = false;
    for (const drone of state.drones) {
      const dist = getDroneProximity(drone);
      if (dist <= 2) {
        drone.alert = true;
        caution = true;
      } else {
        drone.alert = false;
      }

      if (isPlayerInScanRange(drone)) {
        state.stealthStatus = "detected";
        spawnParticles(state.player.x, state.player.y, COLORS.drone, 24);
        playSound("lose");
        saveBest();
        updateHud();
        showOverlay(
          "INTRUSION DETECTED",
          `A scanning bot detected your signal on Sector ${state.level}. Final score: ${state.score}.`,
          "RETRY RUN",
          "game_over"
        );
        return;
      }
    }

    // Check timed security barriers
    for (const barrier of state.barriers) {
      if (barrier.active && barrier.x === state.player.x && barrier.y === state.player.y) {
        state.stealthStatus = "detected";
        spawnParticles(state.player.x, state.player.y, "#ff2e97", 24);
        playSound("lose");
        saveBest();
        updateHud();
        showOverlay(
          "BARRIER BREACH",
          `A timed security barrier locked onto your signal on Sector ${state.level}. Final score: ${state.score}.`,
          "RETRY RUN",
          "game_over"
        );
        return;
      }
    }

    const prevStatus = state.stealthStatus;
    state.stealthStatus = caution ? "caution" : "stealth";
    if (caution && prevStatus !== "caution") {
      playSound("alert");
    } else if (!caution && prevStatus === "caution") {
      state.floatingTexts.push({
        x: state.mazePadding + (state.player.x + 0.5) * state.cellSize,
        y: state.mazePadding + (state.player.y + 0.25) * state.cellSize,
        text: "EVADED",
        life: 0.85,
        maxLife: 0.85,
        color: "#39ff88",
      });
    }
  }

  function stepDrone(drone) {
    const dirs = ["top", "right", "bottom", "left"].filter((d) =>
      canMove(drone.x, drone.y, d)
    );
    if (dirs.length === 0) return;

    const opposite = { top: "bottom", bottom: "top", left: "right", right: "left" };
    const preferred = dirs.filter((d) => d !== opposite[drone.lastDir]);
    const pool = preferred.length > 0 ? preferred : dirs;

    let dir;
    if (drone.alert || drone.patrolMode === "track") {
      // Bias movement toward player's axis when alerted or on tracking patrol
      const dx = state.player.x - drone.x;
      const dy = state.player.y - drone.y;
      const scored = pool.map((d) => {
        const nx = drone.x + (d === "right" ? 1 : d === "left" ? -1 : 0);
        const ny = drone.y + (d === "bottom" ? 1 : d === "top" ? -1 : 0);
        return { d, dist: Math.abs(state.player.x - nx) + Math.abs(state.player.y - ny) };
      });
      scored.sort((a, b) => a.dist - b.dist);
      dir = Math.random() < 0.65 && (Math.abs(dx) + Math.abs(dy) <= 4)
        ? scored[0].d
        : pool[Math.floor(Math.random() * pool.length)];
    } else {
      dir = pool[Math.floor(Math.random() * pool.length)];
    }

    if (dir === "top") drone.y -= 1;
    if (dir === "right") drone.x += 1;
    if (dir === "bottom") drone.y += 1;
    if (dir === "left") drone.x -= 1;
    drone.lastDir = dir;
  }

  function getHeldDirection() {
    if (state.heldKeys.has("ArrowUp") || state.heldKeys.has("KeyW")) return "top";
    if (state.heldKeys.has("ArrowRight") || state.heldKeys.has("KeyD")) return "right";
    if (state.heldKeys.has("ArrowDown") || state.heldKeys.has("KeyS")) return "bottom";
    if (state.heldKeys.has("ArrowLeft") || state.heldKeys.has("KeyA")) return "left";
    return null;
  }

  function update(dt) {
    state.pulse += dt * 4;

    if (state.mode === "playing") {
      state.elapsedMs += dt * 1000;
      state.remainingMs = Math.max(0, state.remainingMs - dt * 1000);
      updateHud();

      if (state.remainingMs <= 0) {
        state.stealthStatus = "detected";
        playSound("lose");
        saveBest();
        updateHud();
        showOverlay(
          "TIME EXPIRED",
          `Security lockdown engaged before you reached the exit on Sector ${state.level}. Final score: ${state.score}.`,
          "RETRY RUN",
          "game_over"
        );
        return;
      }

      // Smooth player movement while holding a key
      state.moveCooldown = Math.max(0, state.moveCooldown - dt);
      const dir = getHeldDirection();
      if (dir && state.moveCooldown === 0) {
        tryMovePlayer(dir);
        state.moveCooldown = 0.11;
      }

      // Move scanning bots, change scan directions & react to proximity
      for (const drone of state.drones) {
        drone.flipTimer -= dt;
        if (drone.flipTimer <= 0) {
          drone.scanDir *= -1;
          drone.flipTimer = 1.8 + Math.random() * 2.2;
        }
        const scanSpeed = drone.alert ? 5.2 : 2.6;
        drone.scanAngle += dt * scanSpeed * drone.scanDir;

        const stepInterval = drone.alert ? drone.interval * 0.72 : drone.interval;
        drone.timer += dt;
        if (drone.timer >= stepInterval) {
          drone.timer = 0;
          stepDrone(drone);
          checkDroneCollision();
        }
        const lerp = Math.min(1, dt * 14);
        drone.renderX += (drone.x - drone.renderX) * lerp;
        drone.renderY += (drone.y - drone.renderY) * lerp;
      }

      // Rotate laser scanners
      for (const laser of state.lasers) {
        laser.angle += laser.speed * dt;
      }

      // Cycle timed security barriers
      for (const barrier of state.barriers) {
        barrier.timer = (barrier.timer + dt) % barrier.cycle;
        barrier.active = barrier.timer < barrier.cycle * 0.5;
        if (barrier.active && barrier.x === state.player.x && barrier.y === state.player.y) {
          checkDroneCollision();
        }
      }
    }

    // Smooth player visual interpolation
    const lerp = Math.min(1, dt * 18);
    state.player.renderX += (state.player.x - state.player.renderX) * lerp;
    state.player.renderY += (state.player.y - state.player.renderY) * lerp;

    // Fade motion trail
    for (let i = state.trail.length - 1; i >= 0; i--) {
      state.trail[i].life -= dt;
      if (state.trail[i].life <= 0) state.trail.splice(i, 1);
    }

    // Update particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    }

    // Update floating score popups
    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      const ft = state.floatingTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        state.floatingTexts.splice(i, 1);
        continue;
      }
      ft.y -= 36 * dt;
    }
  }

  function draw() {
    const cs = state.cellSize;
    const pad = state.mazePadding;
    const size = state.boardSize;

    // Dark navy radial background
    const bgGrad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      cs,
      size * 0.5,
      size * 0.5,
      size * 0.72
    );
    bgGrad.addColorStop(0, COLORS.bgDeep);
    bgGrad.addColorStop(1, COLORS.bg);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(pad, pad);

    const gridW = state.cols * cs;
    const gridH = state.rows * cs;

    // Digital grid backdrop
    ctx.strokeStyle = COLORS.gridLine;
    ctx.lineWidth = 1;
    for (let x = 0; x <= state.cols; x++) {
      ctx.beginPath();
      ctx.moveTo(x * cs, 0);
      ctx.lineTo(x * cs, gridH);
      ctx.stroke();
    }
    for (let y = 0; y <= state.rows; y++) {
      ctx.beginPath();
      ctx.moveTo(0, y * cs);
      ctx.lineTo(gridW, y * cs);
      ctx.stroke();
    }

    // Entrance marker
    const inX = (state.entrance.x + 0.5) * cs;
    const inY = (state.entrance.y + 0.5) * cs;
    ctx.save();
    ctx.fillStyle = "rgba(0, 229, 255, 0.16)";
    ctx.strokeStyle = "rgba(0, 229, 255, 0.55)";
    ctx.lineWidth = Math.max(1.5, cs * 0.045);
    ctx.beginPath();
    ctx.rect(state.entrance.x * cs + cs * 0.14, state.entrance.y * cs + cs * 0.14, cs * 0.72, cs * 0.72);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(0, 229, 255, 0.8)";
    ctx.font = `700 ${Math.max(8, Math.floor(cs * 0.18))}px ui-monospace, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("IN", inX, inY);
    ctx.restore();

    // Neon blue pathway traces along open corridors
    ctx.save();
    ctx.strokeStyle = COLORS.pathway;
    ctx.lineWidth = Math.max(2, cs * 0.14);
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let y = 0; y < state.rows; y++) {
      for (let x = 0; x < state.cols; x++) {
        const cell = state.grid[y][x];
        const cx = (x + 0.5) * cs;
        const cy = (y + 0.5) * cs;
        if (!cell.walls.right && x < state.cols - 1) {
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + cs, cy);
        }
        if (!cell.walls.bottom && y < state.rows - 1) {
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx, cy + cs);
        }
      }
    }
    ctx.stroke();

    // Subtle circuit dots at cell centers
    ctx.fillStyle = COLORS.pathwayGlow;
    for (let y = 0; y < state.rows; y++) {
      for (let x = 0; x < state.cols; x++) {
        ctx.beginPath();
        ctx.arc((x + 0.5) * cs, (y + 0.5) * cs, Math.max(1.5, cs * 0.04), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Exit portal
    const exitUnlocked = state.collected === state.nodes.length;
    const ex = (state.exit.x + 0.5) * cs;
    const ey = (state.exit.y + 0.5) * cs;
    const exitRadius = cs * (0.29 + Math.sin(state.pulse) * 0.03);

    ctx.save();
    ctx.beginPath();
    ctx.arc(ex, ey, exitRadius * 1.25, 0, Math.PI * 2);
    ctx.strokeStyle = exitUnlocked ? "rgba(57, 255, 136, 0.35)" : "rgba(168, 85, 247, 0.3)";
    ctx.lineWidth = Math.max(1.5, cs * 0.04);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(ex, ey, exitRadius, 0, Math.PI * 2);
    ctx.strokeStyle = exitUnlocked ? COLORS.exitOpen : COLORS.exitLocked;
    ctx.lineWidth = Math.max(2, cs * 0.08);
    if (exitUnlocked) {
      ctx.shadowColor = COLORS.exitOpen;
      ctx.shadowBlur = 18;
    }
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(ex, ey, exitRadius * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = exitUnlocked ? COLORS.exitOpen : COLORS.exitLocked;
    ctx.fill();

    ctx.fillStyle = exitUnlocked ? COLORS.exitOpen : "#9db3d4";
    ctx.font = `700 ${Math.max(8, Math.floor(cs * 0.17))}px ui-monospace, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("EXIT", ex, ey - exitRadius * 1.15);
    ctx.restore();

    // Data nodes (purple cyber shards)
    for (const node of state.nodes) {
      if (node.collected) continue;
      const nx = (node.x + 0.5) * cs;
      const ny = (node.y + 0.5) * cs;
      const r = cs * (0.14 + Math.sin(state.pulse + node.x + node.y) * 0.02);

      ctx.save();
      ctx.translate(nx, ny);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = COLORS.node;
      ctx.shadowColor = "#a855f7";
      ctx.shadowBlur = 14;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.fillStyle = COLORS.nodeCore;
      ctx.fillRect(-r * 0.45, -r * 0.45, r * 0.9, r * 0.9);
      ctx.restore();
    }

    // Maze walls (outer purple aura + glowing cyan border)
    ctx.save();
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let y = 0; y < state.rows; y++) {
      for (let x = 0; x < state.cols; x++) {
        const cell = state.grid[y][x];
        const px = x * cs;
        const py = y * cs;

        if (cell.walls.top) {
          ctx.moveTo(px, py);
          ctx.lineTo(px + cs, py);
        }
        if (cell.walls.right) {
          ctx.moveTo(px + cs, py);
          ctx.lineTo(px + cs, py + cs);
        }
        if (cell.walls.bottom) {
          ctx.moveTo(px, py + cs);
          ctx.lineTo(px + cs, py + cs);
        }
        if (cell.walls.left) {
          ctx.moveTo(px, py);
          ctx.lineTo(px, py + cs);
        }
      }
    }
    ctx.strokeStyle = COLORS.wallPurple;
    ctx.lineWidth = Math.max(4, cs * 0.12);
    ctx.stroke();

    ctx.strokeStyle = COLORS.wallEdge;
    ctx.lineWidth = Math.max(2, cs * 0.06);
    ctx.shadowColor = "rgba(0, 229, 255, 0.72)";
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.restore();

    // Timed security barriers (Sector 2+)
    for (const barrier of state.barriers) {
      const bx = barrier.x * cs + cs * 0.12;
      const by = barrier.y * cs + cs * 0.12;
      const bw = cs * 0.76;
      ctx.save();
      if (barrier.active) {
        ctx.fillStyle = "rgba(255, 46, 151, 0.24)";
        ctx.strokeStyle = "#ff2e97";
        ctx.shadowColor = "#ff2e97";
        ctx.shadowBlur = 12;
        ctx.lineWidth = Math.max(2, cs * 0.05);
        ctx.fillRect(bx, by, bw, bw);
        ctx.strokeRect(bx, by, bw, bw);
      } else {
        ctx.strokeStyle = "rgba(168, 85, 247, 0.35)";
        ctx.lineWidth = 1.25;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(bx, by, bw, bw);
      }
      ctx.restore();
    }

    // Rotating laser scanners (Sector 2+)
    for (const laser of state.lasers) {
      const lx = (laser.x + 0.5) * cs;
      const ly = (laser.y + 0.5) * cs;
      const beamLen = cs * 1.15;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(laser.angle);
      ctx.strokeStyle = "rgba(255, 46, 151, 0.85)";
      ctx.shadowColor = "#ff2e97";
      ctx.shadowBlur = 12;
      ctx.lineWidth = Math.max(2, cs * 0.06);
      ctx.beginPath();
      ctx.moveTo(-beamLen, 0);
      ctx.lineTo(beamLen, 0);
      ctx.stroke();

      ctx.fillStyle = "#ffae00";
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(3, cs * 0.1), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Red/orange scanning bots with detection range
    for (const drone of state.drones) {
      const dx = (drone.renderX + 0.5) * cs;
      const dy = (drone.renderY + 0.5) * cs;
      const r = cs * 0.24;
      const scanRadius = cs * 1.1;

      // Detection radar ring & sweeping cone
      ctx.save();
      ctx.translate(dx, dy);
      const alertPulse = drone.alert ? 1 + Math.sin(state.pulse * 2.5) * 0.12 : 1;
      ctx.beginPath();
      ctx.arc(0, 0, scanRadius * alertPulse, 0, Math.PI * 2);
      ctx.fillStyle = drone.alert ? "rgba(255, 77, 46, 0.28)" : COLORS.droneScan;
      ctx.fill();
      ctx.strokeStyle = drone.alert ? "#ff4d2e" : COLORS.droneScanEdge;
      ctx.lineWidth = drone.alert ? 2 : 1.25;
      ctx.setLineDash([4, 4]);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, scanRadius * alertPulse, drone.scanAngle, drone.scanAngle + Math.PI * 0.45);
      ctx.closePath();
      ctx.fillStyle = drone.alert ? "rgba(255, 77, 46, 0.36)" : "rgba(255, 138, 0, 0.24)";
      ctx.fill();
      ctx.restore();

      // Warning indicator above alerted bots
      if (drone.alert) {
        ctx.save();
        ctx.fillStyle = "#ffae00";
        ctx.shadowColor = "#ff4d2e";
        ctx.shadowBlur = 10;
        ctx.font = `900 ${Math.max(12, Math.floor(cs * 0.38))}px ui-monospace, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("!", dx, dy - r * 1.9 + Math.sin(state.pulse * 3) * 2);
        ctx.restore();
      }

      // Bot chassis
      ctx.save();
      ctx.fillStyle = COLORS.drone;
      ctx.shadowColor = COLORS.drone;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(dx, dy - r);
      ctx.lineTo(dx + r, dy);
      ctx.lineTo(dx, dy + r);
      ctx.lineTo(dx - r, dy);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = COLORS.droneCore;
      ctx.beginPath();
      ctx.arc(dx, dy, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Player motion trail
    for (const t of state.trail) {
      const alpha = Math.max(0, t.life / 0.28) * 0.4;
      const tx = (t.x + 0.5) * cs;
      const ty = (t.y + 0.5) * cs;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = COLORS.player;
      ctx.beginPath();
      ctx.arc(tx, ty, cs * 0.16 * (t.life / 0.28), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Cyber-agent digital avatar
    const px = (state.player.renderX + 0.5) * cs;
    const py = (state.player.renderY + 0.5) * cs;
    const pr = cs * 0.26;

    ctx.save();
    ctx.translate(px, py);

    // Rotating holographic targeting ring
    ctx.save();
    ctx.rotate(state.pulse * 0.45);
    ctx.strokeStyle = "rgba(168, 85, 247, 0.72)";
    ctx.lineWidth = Math.max(1.5, cs * 0.04);
    ctx.setLineDash([cs * 0.16, cs * 0.12]);
    ctx.beginPath();
    ctx.arc(0, 0, pr * 1.28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Directional cyber-agent chassis
    ctx.rotate(state.player.facing);
    ctx.shadowColor = COLORS.player;
    ctx.shadowBlur = 16;

    // Hexagonal armored silhouette pointing forward
    ctx.fillStyle = "#0a1c38";
    ctx.strokeStyle = COLORS.player;
    ctx.lineWidth = Math.max(2, cs * 0.055);
    ctx.beginPath();
    ctx.moveTo(pr * 1.08, 0);
    ctx.lineTo(pr * 0.35, -pr * 0.82);
    ctx.lineTo(-pr * 0.82, -pr * 0.62);
    ctx.lineTo(-pr * 0.6, 0);
    ctx.lineTo(-pr * 0.82, pr * 0.62);
    ctx.lineTo(pr * 0.35, pr * 0.82);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing cyan visor
    ctx.fillStyle = COLORS.playerCore;
    ctx.beginPath();
    ctx.moveTo(pr * 0.66, 0);
    ctx.lineTo(pr * 0.16, -pr * 0.36);
    ctx.lineTo(pr * 0.04, 0);
    ctx.lineTo(pr * 0.16, pr * 0.36);
    ctx.closePath();
    ctx.fill();

    // Power core dot
    ctx.fillStyle = "#c084fc";
    ctx.beginPath();
    ctx.arc(-pr * 0.25, 0, pr * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();

    // Danger-zone edge pulse when player is in caution state
    if (state.stealthStatus === "caution" && state.mode === "playing") {
      const pulseAlpha = 0.16 + Math.sin(state.pulse * 3) * 0.1;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 77, 46, ${pulseAlpha + 0.28})`;
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, size - 8, size - 8);
      ctx.restore();
    }

    // Particles
    for (const p of state.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating score popups
    for (const ft of state.floatingTexts) {
      const alpha = Math.max(0, ft.life / ft.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ft.color;
      ctx.shadowColor = "#a855f7";
      ctx.shadowBlur = 10;
      ctx.font = `700 ${Math.max(12, Math.floor(state.cellSize * 0.28))}px ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  function loop(timestamp) {
    if (!state.lastTime) state.lastTime = timestamp;
    const dt = Math.min(0.05, (timestamp - state.lastTime) / 1000);
    state.lastTime = timestamp;

    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  // Input handlers
  window.addEventListener("keydown", (event) => {
    const moveKeys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD"];
    if (moveKeys.includes(event.code)) {
      event.preventDefault();
      if (!state.heldKeys.has(event.code)) {
        state.heldKeys.add(event.code);
        const dir = {
          ArrowUp: "top",
          KeyW: "top",
          ArrowRight: "right",
          KeyD: "right",
          ArrowDown: "bottom",
          KeyS: "bottom",
          ArrowLeft: "left",
          KeyA: "left",
        }[event.code];
        tryMovePlayer(dir);
        state.moveCooldown = 0.16;
      }
    } else if (event.code === "KeyR") {
      startNewRun();
    } else if (event.code === "Enter" && state.mode !== "playing") {
      actionBtn.click();
    }
  });

  window.addEventListener("keyup", (event) => {
    state.heldKeys.delete(event.code);
  });

  levelButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const chosen = Number(btn.dataset.level) || 1;
      state.selectedLevel = chosen;
      levelButtons.forEach((b) => b.classList.toggle("active", b === btn));
      setupLevel(chosen);
    });
  });

  playBtn.addEventListener("click", () => startNewRun(state.selectedLevel));

  instructionsBtn.addEventListener("click", () => {
    state.mode = "instructions";
    showPanel("instructions");
  });

  backToMenuBtn.addEventListener("click", showMenu);
  statusRestartBtn.addEventListener("click", () => startNewRun(state.level));
  statusMenuBtn.addEventListener("click", showMenu);

  actionBtn.addEventListener("click", () => {
    if (state.mode === "level_clear") {
      nextLevel();
    } else {
      startNewRun(state.selectedLevel);
    }
  });

  restartBtn.addEventListener("click", () => startNewRun(state.selectedLevel));

  window.addEventListener("resize", resizeCanvas);

  // Initialize first preview maze
  setupLevel(1);
  requestAnimationFrame(loop);
})();
