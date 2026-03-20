(() => {
  const CONFIG = {
    arenaHalfSize: 16,
    playerSpeed: 5.2,
    enemySpeed: 4.6,
    attackRange: 3.2,
    grabRange: 2.4,
    attackCooldownMs: 450,
    hungerDrainPerSecond: 1.7,
    hungerRewardPerFoodPickup: 12,
    playerHitStunMs: 280,
    enemyHitStunMs: 1800,
    enemySlamStunMs: 2400,
    droppedFoodLifetimeSec: 9,
    droppedFoodPickupRange: 1.2,
    droppedFoodScatterRadius: 0.8,
    enemyRespawnDelayMs: 1200,
    playerMaxHealth: 100,
    enemyMaxHealth: 100,
    isoScale: 18,
    isoHeightScale: 14,
    isoOffsetY: 0.64,
    ringHeight: 1.8,
    runMultiplier: 1.22,
    ropeBounceFactor: 0.68,
    friction: 0.88,
    maxWalkSpeed: 0.23,
    maxRunSpeed: 0.31,
    enemyPreferredDistance: 4.0,
    enemyTooCloseDistance: 2.2,
    slamLaydownMs: 30000,
    playerScale: 1.12,
    ropeClimbRange: 1.1,
    ropeClimbDurationMs: 1050,
    hoboHammerDamageMin: 24,
    hoboHammerDamageMax: 34,
    hoboHammerShockStunMs: 2800,
    pinRange: 2.1,
    pinCountStepMs: 850,
    pinKickoutBaseChance: 0.72,
    pinFoodSuppression: 0.035,
  };

  const state = {
    foodWon: 0,
    hunger: 100,
    playerHealth: CONFIG.playerMaxHealth,
    enemyHealth: CONFIG.enemyMaxHealth,
    gameOver: false,
    victory: false,
    canAttackAt: 0,
    lastTs: performance.now(),
    isRunning: false,
    enemyStrafeSign: 1,
    nextEnemyDecisionAt: performance.now() + 450,
    enemyMode: "approach", // approach | strafe | retreat | hold
    playerAttackAnim: null,
    enemyAttackAnim: null,
    popups: [],
    droppedFoods: [],
    carriedEnemy: false,
    playerStunnedUntil: 0,
    enemyStunnedUntil: 0,
    nextEnemyRespawnAt: 0,
    slamLaydownUntil: 0,
    enemySlamSpot: null,
    ropeClimb: null,
    hoboHammer: null,
    pinAttempt: null,
    showboatUntil: 0,
    nextShowboatAt: performance.now() + 2600,
  };

  const ui = {
    health: document.getElementById("health"),
    enemyHealth: document.getElementById("enemyHealth"),
    hunger: document.getElementById("hunger"),
    food: document.getElementById("food"),
    message: document.getElementById("message"),
    runToggle: document.getElementById("runToggle"),
    slamClock: document.getElementById("slamClock"),
  };

  const app = document.getElementById("app");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  app.appendChild(canvas);

  const keys = new Set();

  const FOOD_TYPES = ["burger", "hotdog", "pizza", "fries"];

  const lines = {
    playerHit: [
      "POW! Dinner first, nap later!",
      "That hit bought half a sandwich!",
      "Soup money combo!",
      "I can taste victory tacos!",
    ],
    playerBig: [
      "SLAM! Buffet secured!",
      "That move smelled like hot pizza!",
      "Big move. Big meal.",
      "Slam now, snack later!",
    ],
    enemyHit: [
      "Oof! My ribs filed a complaint!",
      "Hey! My face is rented!",
      "Bruh, that was unnecessary.",
      "I need an ice pack and therapy.",
    ],
  };

  const player = {
    x: -4,
    z: 0,
    vx: 0,
    vz: 0,
    yBob: 0,
    color: "#f6d652",
    accent: "#111111",
    hasDreads: true,
    hasCharlieBrownShirt: true,
    hairColor: "#2d1e13",
    downUntil: 0,
  };

  const enemy = {
    x: 5,
    z: 0,
    vx: 0,
    vz: 0,
    yBob: 0,
    color: "#c1272d",
    accent: "#191919",
    hasDreads: false,
    hasCharlieBrownShirt: false,
    hairColor: "#222222",
    hitFlashUntil: 0,
    downUntil: 0,
  };

  let playerHitFlashUntil = 0;

  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

  if (ui.runToggle) {
    ui.runToggle.addEventListener("click", () => setRunning(!state.isRunning));
  }

  resizeCanvas();
  updateHud();
  ui.message.textContent = "Bell rings. Stun opponents and scoop food for stamina.";
  requestAnimationFrame(loop);

  function onKeyDown(event) {
    const key = event.key.toLowerCase();
    keys.add(key);

    if (key === " ") {
      event.preventDefault();
      if (state.ropeClimb && state.ropeClimb.phase === "perched") {
        launchHoboHammer();
      } else {
        attemptPlayerAttack();
      }
    }

    if (key === "g") {
      event.preventDefault();
      attemptGrabOrSlam();
    }

    if (key === "e") {
      event.preventDefault();
      attemptRopeClimb();
    }

    if (key === "p") {
      event.preventDefault();
      attemptPin();
    }

    if (key === "shift") setRunning(!state.isRunning);
    if (key === "r") resetRound(true);
  }

  function setRunning(enabled) {
    state.isRunning = enabled;
    if (!ui.runToggle) return;
    ui.runToggle.textContent = `Run: ${enabled ? "ON" : "OFF"}`;
    ui.runToggle.classList.toggle("active", enabled);
    ui.runToggle.setAttribute("aria-pressed", String(enabled));
  }

  function loop(ts) {
    const dt = Math.min(0.05, (ts - state.lastTs) / 1000);
    state.lastTs = ts;

    if (!state.gameOver && !state.victory) {
      updateRopeLaydown(ts);
      updateRopeClimb(ts);
      updateHoboHammer(ts);
      updatePinAttempt(ts);
      processMovement(dt, ts);
      processEnemyAi(dt, ts);
      processHunger(dt);
      updateDroppedFoods(dt);
      handleFoodPickup();
    }

    player.yBob = Math.sin(ts * 0.01) * 0.08;
    enemy.yBob = Math.sin(ts * 0.01 + 1.7) * 0.08;

    updateAnimations(ts);
    updatePopups(dt);
    render(ts);
    requestAnimationFrame(loop);
  }

  function processMovement(dt, ts) {
    if (state.pinAttempt) {
      dampEntity(player, 0.72);
      return;
    }

    if (state.ropeClimb || state.hoboHammer) {
      dampEntity(player, 0.75);
      return;
    }

    if (ts < state.playerStunnedUntil || ts < player.downUntil) {
      dampEntity(player, 0.82);
      player.x += player.vx;
      player.z += player.vz;
      bounceOnRopes(player);
      return;
    }

    let inputX = 0;
    let inputZ = 0;
    if (keys.has("w")) inputZ -= 1;
    if (keys.has("s")) inputZ += 1;
    if (keys.has("a")) inputX -= 1;
    if (keys.has("d")) inputX += 1;

    const len = Math.hypot(inputX, inputZ);
    if (len > 0) {
      inputX /= len;
      inputZ /= len;
    }

    const speed = CONFIG.playerSpeed * (state.isRunning ? CONFIG.runMultiplier : 1);
    player.vx += inputX * speed * dt * 1.9;
    player.vz += inputZ * speed * dt * 1.9;

    player.vx *= CONFIG.friction;
    player.vz *= CONFIG.friction;

    clampVelocity(player, state.isRunning ? CONFIG.maxRunSpeed : CONFIG.maxWalkSpeed);

    player.x += player.vx;
    player.z += player.vz;

    if (state.carriedEnemy) {
      enemy.x = player.x + 0.45;
      enemy.z = player.z - 0.15;
      enemy.vx = player.vx;
      enemy.vz = player.vz;
    }

    bounceOnRopes(player);
    if (state.carriedEnemy) bounceOnRopes(enemy);
  }

  function processEnemyAi(dt, ts) {
    if (state.nextEnemyRespawnAt > 0) {
      dampEntity(enemy, 0.8);
      if (ts >= state.nextEnemyRespawnAt) respawnEnemy(ts);
      return;
    }

    if (state.pinAttempt || state.ropeClimb || state.hoboHammer) {
      dampEntity(enemy, 0.84);
      return;
    }

    if (ts < state.showboatUntil) {
      enemy.vx *= 0.9;
      enemy.vz *= 0.9;
      return;
    }

    if (state.carriedEnemy) return;
    if (ts < enemy.downUntil || ts < state.enemyStunnedUntil) {
      dampEntity(enemy, 0.8);
      enemy.x += enemy.vx;
      enemy.z += enemy.vz;
      bounceOnRopes(enemy);
      return;
    }

    const dx = player.x - enemy.x;
    const dz = player.z - enemy.z;
    const dist = Math.hypot(dx, dz);

    if (ts >= state.nextEnemyDecisionAt) {
      state.enemyStrafeSign *= -1;
      state.nextEnemyDecisionAt = ts + 380 + Math.random() * 520;

      if (dist > CONFIG.enemyPreferredDistance + 1.1) state.enemyMode = "approach";
      else if (dist < CONFIG.enemyTooCloseDistance) state.enemyMode = "retreat";
      else {
        const roll = Math.random();
        state.enemyMode = roll < 0.45 ? "strafe" : roll < 0.75 ? "hold" : "approach";
      }
    }

    if (dist > 0.001) {
      if (dist > CONFIG.enemyPreferredDistance + 2.4 && ts >= state.nextShowboatAt && Math.random() < 0.012) {
        state.showboatUntil = ts + 1900;
        state.nextShowboatAt = ts + 3200 + Math.random() * 2600;
        spawnPopup(Math.random() < 0.5 ? "🕺" : "AIR GUITAR", enemy.x, enemy.z, "#b7d5ff");
        ui.message.textContent = "Both fighters clown around for a second.";
        return;
      }
      const nx = dx / dist;
      const nz = dz / dist;

      if (state.enemyMode === "approach") {
        enemy.vx += nx * CONFIG.enemySpeed * dt * 1.25;
        enemy.vz += nz * CONFIG.enemySpeed * dt * 1.25;
      } else if (state.enemyMode === "retreat") {
        enemy.vx -= nx * CONFIG.enemySpeed * dt * 1.2;
        enemy.vz -= nz * CONFIG.enemySpeed * dt * 1.2;
      } else if (state.enemyMode === "strafe") {
        enemy.vx += -nz * CONFIG.enemySpeed * dt * 0.95 * state.enemyStrafeSign;
        enemy.vz += nx * CONFIG.enemySpeed * dt * 0.95 * state.enemyStrafeSign;
      } else {
        enemy.vx *= 0.96;
        enemy.vz *= 0.96;
      }
    }

    enemy.vx *= 0.88;
    enemy.vz *= 0.88;
    clampVelocity(enemy, 0.29);
    enemy.x += enemy.vx;
    enemy.z += enemy.vz;
    bounceOnRopes(enemy);

    if (dist < CONFIG.attackRange && Math.random() < 0.009) {
      const damage = 4 + Math.floor(Math.random() * 8);
      state.playerHealth = Math.max(0, state.playerHealth - damage);
      playerHitFlashUntil = ts + 120;
      triggerAttackAnim("enemy", ts);
      spawnPopup(randomLine(lines.enemyHit), player.x, player.z, "#ff9d9d");
      state.playerStunnedUntil = Math.max(state.playerStunnedUntil, ts + CONFIG.playerHitStunMs);
      maybeKnockdown(player, ts, 0.16);

      if (state.playerHealth <= 0) {
        state.gameOver = true;
        ui.message.innerHTML = "Miles got pinned. No meal tonight. Press <kbd>R</kbd>.";
      }
      updateHud();
    }
  }

  function processHunger(dt) {
    state.hunger = Math.max(0, state.hunger - CONFIG.hungerDrainPerSecond * dt);
    if (state.hunger <= 0) {
      state.gameOver = true;
      ui.message.innerHTML = "Hunger took Miles down. Press <kbd>R</kbd> to restart.";
    }
    updateHud();
  }

  function attemptPlayerAttack() {
    if (state.gameOver || state.victory || state.carriedEnemy || state.nextEnemyRespawnAt > 0 || state.ropeClimb || state.hoboHammer || state.pinAttempt) return;

    const now = performance.now();
    if (now < state.canAttackAt) return;
    state.canAttackAt = now + CONFIG.attackCooldownMs;
    triggerAttackAnim("player", now);

    const dist = distance(player, enemy);
    if (dist > CONFIG.attackRange || now < enemy.downUntil) {
      ui.message.textContent = "Swing and miss. Get closer.";
      return;
    }

    const damage = 8 + Math.floor(Math.random() * 10);
    state.enemyHealth = Math.max(0, state.enemyHealth - damage);
    enemy.hitFlashUntil = now + 120;
    state.enemyStunnedUntil = Math.max(state.enemyStunnedUntil, now + CONFIG.enemyHitStunMs);

    spawnPopup(Math.random() > 0.45 ? "POW!" : "BAM!", enemy.x, enemy.z, "#ffe57f");
    spawnDroppedFood(enemy.x, enemy.z, damage >= 15 ? 2 : 1);
    ui.message.textContent = "Nice hit. He’s stunned — grab the dropped food!";

    if (damage >= 15) {
      spawnPopup(randomLine(lines.playerBig), enemy.x + 0.2, enemy.z - 0.2, "#aef7be");
      maybeKnockdown(enemy, now, 0.45);
    } else {
      maybeKnockdown(enemy, now, 0.2);
    }

    if (state.enemyHealth <= 0) {
      spawnDroppedFood(enemy.x, enemy.z, 3);
      scheduleEnemyRespawn(now);
      ui.message.innerHTML = "Opponent dropped a stash! Scoop it up before it fades.";
    }

    updateHud();
  }

  function attemptGrabOrSlam() {
    if (state.gameOver || state.victory || state.nextEnemyRespawnAt > 0 || state.ropeClimb || state.hoboHammer || state.pinAttempt) return;
    const now = performance.now();

    if (state.carriedEnemy) {
      // Slam.
      state.carriedEnemy = false;
      state.enemyStunnedUntil = Math.max(state.enemyStunnedUntil, now + CONFIG.enemySlamStunMs);
      enemy.downUntil = now + 950;
      enemy.vx = player.vx * 0.65;
      enemy.vz = player.vz * 0.65;

      const slamDamage = 14 + Math.floor(Math.random() * 10);
      state.enemyHealth = Math.max(0, state.enemyHealth - slamDamage);

      triggerAttackAnim("player", now);
      spawnPopup("KRAK-BOOM!", enemy.x, enemy.z, "#ffef9a");
      spawnPopup(randomLine(lines.playerBig), enemy.x + 0.25, enemy.z, "#c8ffb5");
      spawnDroppedFood(enemy.x, enemy.z, 2);
      applySlamLaydown(now);
      ui.message.textContent = "Slam landed. Opponent is DOWN for 30 seconds at that spot.";

      if (state.enemyHealth <= 0) {
        spawnDroppedFood(enemy.x, enemy.z, 3);
        scheduleEnemyRespawn(now);
        ui.message.innerHTML = "Big slam! Food everywhere — collect it fast.";
      }
      updateHud();
      return;
    }

    if (now < enemy.downUntil) {
      ui.message.textContent = "He’s already down. Hit him with a slam next time.";
      return;
    }

    if (distance(player, enemy) > CONFIG.grabRange) {
      ui.message.textContent = "Too far to grab. Get in close.";
      return;
    }

    state.carriedEnemy = true;
    enemy.vx = 0;
    enemy.vz = 0;
    enemy.downUntil = now + 200; // tiny lock while grabbed
    ui.message.textContent = "Got him! Press G again to SLAM.";
    spawnPopup("GRAB!", enemy.x, enemy.z, "#d2e5ff");
  }

  function maybeKnockdown(entity, ts, chance) {
    if (Math.random() > chance) return;
    entity.downUntil = ts + 760;
    entity.vx *= 0.5;
    entity.vz *= 0.5;
    spawnPopup("THUD!", entity.x, entity.z, "#ffd1d1");
  }

  function updateRopeLaydown(ts) {
    if (!state.enemySlamSpot) return;

    if (ts < state.slamLaydownUntil) {
      enemy.x = state.enemySlamSpot.x;
      enemy.z = state.enemySlamSpot.z;
      enemy.vx = 0;
      enemy.vz = 0;
      enemy.downUntil = Math.max(enemy.downUntil, ts + 120);
      return;
    }

    state.enemySlamSpot = null;
    state.slamLaydownUntil = 0;
    ui.message.textContent = "Opponent finally staggered back up.";
    updateHud();
  }

  function applySlamLaydown(ts) {
    state.enemySlamSpot = { x: enemy.x, z: enemy.z };
    state.slamLaydownUntil = ts + CONFIG.slamLaydownMs;
    enemy.downUntil = Math.max(enemy.downUntil, state.slamLaydownUntil);
    state.enemyStunnedUntil = Math.max(state.enemyStunnedUntil, state.slamLaydownUntil);
    updateHud();
  }

  function attemptRopeClimb() {
    if (state.gameOver || state.victory || state.pinAttempt || state.carriedEnemy || state.hoboHammer) return;
    if (state.ropeClimb) return;

    const now = performance.now();
    const corner = nearestRingCorner(player.x, player.z);
    if (!corner || corner.dist > CONFIG.ropeClimbRange) {
      ui.message.textContent = "You can only climb from a corner.";
      return;
    }

    state.ropeClimb = {
      phase: "climbing",
      startedAt: now,
      reachesAt: now + CONFIG.ropeClimbDurationMs,
      holdUntil: now + CONFIG.ropeClimbDurationMs + 1700,
      edge: { x: corner.x, z: corner.z },
    };

    player.vx = 0;
    player.vz = 0;
    spawnPopup("CLIMB!", player.x, player.z, "#b8d8ff");
    ui.message.textContent = "Climbing rope... press SPACE on top for HOBO Hammer.";
  }

  function updateRopeClimb(ts) {
    if (!state.ropeClimb) return;

    if (state.ropeClimb.phase === "climbing" && ts >= state.ropeClimb.reachesAt) {
      state.ropeClimb.phase = "perched";
      ui.message.textContent = "Top rope ready. Press SPACE to launch HOBO Hammer.";
    }

    if (state.ropeClimb.phase === "perched" && ts >= state.ropeClimb.holdUntil) {
      state.ropeClimb = null;
      ui.message.textContent = "You hopped down from the ropes.";
    }

    if (state.ropeClimb) {
      const p = state.ropeClimb.edge;
      player.x = p.x;
      player.z = p.z;
    }
  }

  function launchHoboHammer() {
    if (!state.ropeClimb || state.ropeClimb.phase !== "perched") return;

    const now = performance.now();
    state.hoboHammer = {
      startedAt: now,
      landsAt: now + 580,
      fromX: player.x,
      fromZ: player.z,
      targetX: enemy.x,
      targetZ: enemy.z,
    };
    state.ropeClimb = null;
    triggerAttackAnim("player", now);
    spawnPopup("HOBO HAMMER!", player.x, player.z, "#ffe29b");
    ui.message.textContent = "Banes launches the HOBO Hammer elbow!";
  }

  function updateHoboHammer(ts) {
    if (!state.hoboHammer) return;

    const move = state.hoboHammer;
    const total = move.landsAt - move.startedAt;
    const t = Math.min(1, (ts - move.startedAt) / Math.max(1, total));
    player.x = move.fromX + (move.targetX - move.fromX) * t;
    player.z = move.fromZ + (move.targetZ - move.fromZ) * t;

    if (ts < move.landsAt) return;

    state.hoboHammer = null;
    const impactDist = distance(player, enemy);
    if (impactDist <= CONFIG.attackRange + 0.7) {
      const damage = CONFIG.hoboHammerDamageMin + Math.floor(Math.random() * (CONFIG.hoboHammerDamageMax - CONFIG.hoboHammerDamageMin + 1));
      state.enemyHealth = Math.max(0, state.enemyHealth - damage);
      enemy.downUntil = ts + 1700;
      state.enemyStunnedUntil = Math.max(state.enemyStunnedUntil, ts + CONFIG.hoboHammerShockStunMs);
      spawnPopup("ELBOW DROP!", enemy.x, enemy.z, "#ffd67f");
      spawnDroppedFood(enemy.x, enemy.z, 3);
      applySlamLaydown(ts);
      if (state.enemyHealth <= 0) {
        spawnDroppedFood(enemy.x, enemy.z, 3);
        scheduleEnemyRespawn(ts);
      }
      ui.message.textContent = "HOBO Hammer landed!";
      updateHud();
      return;
    }

    spawnPopup("WHIFF", player.x, player.z, "#ffd1d1");
    ui.message.textContent = "HOBO Hammer missed. Crowd fake-cheers.";
  }

  function attemptPin() {
    if (state.gameOver || state.victory || state.nextEnemyRespawnAt > 0 || state.carriedEnemy || state.ropeClimb || state.hoboHammer || state.pinAttempt) return;

    const now = performance.now();
    if (distance(player, enemy) > CONFIG.pinRange) {
      ui.message.textContent = "Too far to pin. Get on top of them.";
      return;
    }

    if (now >= enemy.downUntil) {
      ui.message.textContent = "Need them down first. Slam or HOBO Hammer them.";
      return;
    }

    state.pinAttempt = {
      startedAt: now,
      nextCountAt: now + CONFIG.pinCountStepMs,
      count: 0,
    };
    player.vx = 0;
    player.vz = 0;
    enemy.vx = 0;
    enemy.vz = 0;
    ui.message.textContent = "PIN ATTEMPT! Ref slides in...";
  }

  function updatePinAttempt(ts) {
    if (!state.pinAttempt) return;

    player.x += (enemy.x - player.x) * 0.2;
    player.z += (enemy.z - player.z) * 0.2;

    if (ts < state.pinAttempt.nextCountAt) return;

    state.pinAttempt.nextCountAt += CONFIG.pinCountStepMs;
    state.pinAttempt.count += 1;
    spawnPopup(String(state.pinAttempt.count), enemy.x + 0.25, enemy.z - 0.2, "#ffffff");

    if (state.pinAttempt.count < 3) return;

    const kickoutChance = Math.max(0.06, CONFIG.pinKickoutBaseChance - state.foodWon * CONFIG.pinFoodSuppression);
    if (Math.random() < kickoutChance) {
      state.pinAttempt = null;
      enemy.downUntil = ts + 500;
      state.enemyStunnedUntil = Math.max(state.enemyStunnedUntil, ts + 450);
      spawnPopup("KICKOUT!", enemy.x, enemy.z, "#ffb0b0");
      ui.message.textContent = "Two-point-nine! They kicked out!";
      return;
    }

    state.pinAttempt = null;
    state.victory = true;
    spawnPopup("WIN!", enemy.x, enemy.z, "#b8ff9f");
    ui.message.innerHTML = "ONE... TWO... THREE! Banes wins by pinfall! Press <kbd>R</kbd> for next bout.";
  }

  function nearestRingCorner(x, z) {
    const edge = CONFIG.arenaHalfSize - 1;
    const corners = [
      { x: -edge, z: -edge },
      { x: edge, z: -edge },
      { x: edge, z: edge },
      { x: -edge, z: edge },
    ];

    let best = null;
    for (const c of corners) {
      const dist = Math.hypot(x - c.x, z - c.z);
      if (!best || dist < best.dist) best = { ...c, dist };
    }
    return best;
  }

  function updateAnimations(ts) {
    updateAnim("playerAttackAnim", ts);
    updateAnim("enemyAttackAnim", ts);
  }

  function updateAnim(key, ts) {
    const anim = state[key];
    if (!anim) return;
    anim.phase = Math.max(0, 1 - (anim.endsAt - ts) / anim.duration);
    if (ts >= anim.endsAt) state[key] = null;
  }

  function triggerAttackAnim(who, ts) {
    const type = Math.random() < 0.5 ? "punch" : "kick";
    const anim = { type, duration: 190, endsAt: ts + 190, phase: 0 };
    if (who === "player") state.playerAttackAnim = anim;
    else state.enemyAttackAnim = anim;
  }

  function spawnPopup(text, x, z, color) {
    state.popups.push({ text, x, z, life: 2.8, rise: 0, color });
    if (state.popups.length > 24) state.popups.shift();
  }

  function spawnDroppedFood(x, z, amount = 1) {
    for (let i = 0; i < amount; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.random() * CONFIG.droppedFoodScatterRadius;
      state.droppedFoods.push({
        x: x + Math.cos(angle) * radius,
        z: z + Math.sin(angle) * radius,
        life: CONFIG.droppedFoodLifetimeSec,
        type: FOOD_TYPES[Math.floor(Math.random() * FOOD_TYPES.length)],
      });
    }
    updateHud();
  }

  function scheduleEnemyRespawn(ts) {
    if (state.nextEnemyRespawnAt > 0) return;
    state.nextEnemyRespawnAt = ts + CONFIG.enemyRespawnDelayMs;
    state.carriedEnemy = false;
    state.enemyStunnedUntil = Math.max(state.enemyStunnedUntil, state.nextEnemyRespawnAt);
    enemy.downUntil = Math.max(enemy.downUntil, state.nextEnemyRespawnAt);
  }

  function respawnEnemy(ts) {
    state.nextEnemyRespawnAt = 0;
    state.enemyHealth = CONFIG.enemyMaxHealth;
    state.enemyStunnedUntil = ts + 420;
    enemy.downUntil = 0;
    enemy.hitFlashUntil = 0;
    enemy.vx = 0;
    enemy.vz = 0;
    enemy.x = 5;
    enemy.z = (Math.random() - 0.5) * 8;
    state.nextEnemyDecisionAt = ts + 260;
    state.enemyMode = "approach";
    spawnPopup("NEW CHALLENGER", enemy.x, enemy.z, "#9ad8ff");
    updateHud();
  }

  function updatePopups(dt) {
    for (const p of state.popups) {
      p.life -= dt;
      p.rise += dt * 0.75;
    }
    state.popups = state.popups.filter((p) => p.life > 0);
  }

  function updateDroppedFoods(dt) {
    for (const food of state.droppedFoods) food.life -= dt;
    state.droppedFoods = state.droppedFoods.filter((food) => food.life > 0);
  }

  function handleFoodPickup() {
    if (state.droppedFoods.length === 0) return;

    const remaining = [];
    for (const food of state.droppedFoods) {
      if (Math.hypot(player.x - food.x, player.z - food.z) <= CONFIG.droppedFoodPickupRange) {
        state.hunger = Math.min(100, state.hunger + CONFIG.hungerRewardPerFoodPickup);
        state.foodWon += 1;
        spawnPopup("+STAMINA", food.x, food.z, "#b4ff9a");
      } else {
        remaining.push(food);
      }
    }

    if (remaining.length !== state.droppedFoods.length) {
      state.droppedFoods = remaining;
      updateHud();
    }
  }

  function resetRound(fullReset) {
    state.playerHealth = CONFIG.playerMaxHealth;
    state.enemyHealth = CONFIG.enemyMaxHealth;
    state.gameOver = false;
    state.victory = false;
    state.canAttackAt = 0;
    state.carriedEnemy = false;
    state.playerAttackAnim = null;
    state.enemyAttackAnim = null;
    state.popups = [];
    state.droppedFoods = [];
    state.nextEnemyRespawnAt = 0;
    state.ropeClimb = null;
    state.hoboHammer = null;
    state.pinAttempt = null;
    state.slamLaydownUntil = 0;
    state.enemySlamSpot = null;
    state.showboatUntil = 0;
    state.nextShowboatAt = performance.now() + 2600;

    if (fullReset && state.hunger <= 0) {
      state.hunger = 85;
      state.foodWon = 0;
    }

    player.x = -4;
    player.z = 0;
    player.vx = 0;
    player.vz = 0;
    player.downUntil = 0;

    enemy.x = 5;
    enemy.z = 0;
    enemy.vx = 0;
    enemy.vz = 0;
    enemy.downUntil = 0;
    state.playerStunnedUntil = 0;
    state.enemyStunnedUntil = 0;

    ui.message.textContent = "Bell rings. Slam keeps them down 30s. Climb ropes from corners only.";
    updateHud();
  }

  function dampEntity(entity, d) {
    entity.vx *= d;
    entity.vz *= d;
  }

  function clampVelocity(entity, maxSpeed) {
    const speed = Math.hypot(entity.vx, entity.vz);
    if (speed <= maxSpeed || speed === 0) return;
    const scale = maxSpeed / speed;
    entity.vx *= scale;
    entity.vz *= scale;
  }

  function bounceOnRopes(entity) {
    const max = CONFIG.arenaHalfSize - 1;
    if (entity.x < -max) {
      entity.x = -max;
      entity.vx = Math.abs(entity.vx) * CONFIG.ropeBounceFactor;
    } else if (entity.x > max) {
      entity.x = max;
      entity.vx = -Math.abs(entity.vx) * CONFIG.ropeBounceFactor;
    }

    if (entity.z < -max) {
      entity.z = -max;
      entity.vz = Math.abs(entity.vz) * CONFIG.ropeBounceFactor;
    } else if (entity.z > max) {
      entity.z = max;
      entity.vz = -Math.abs(entity.vz) * CONFIG.ropeBounceFactor;
    }
  }

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.z - b.z);
  }

  function randomLine(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  function project(x, z, y = 0) {
    const isoX = (x - z) * CONFIG.isoScale;
    const isoY = (x + z) * (CONFIG.isoScale * 0.5) - y * CONFIG.isoHeightScale;
    return {
      x: canvas.width * 0.5 + isoX,
      y: canvas.height * CONFIG.isoOffsetY + isoY,
      scale: 1,
      depth: x + z + y * 0.02,
    };
  }

  function render(ts) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
    sky.addColorStop(0, "#1a2235");
    sky.addColorStop(1, "#0d0f16");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    drawArenaBackground(ts);
    drawRing();
    drawDroppedFood();

    const entities = [
      {
        ...player,
        isEnemy: false,
        flash: ts < playerHitFlashUntil,
        down: ts < player.downUntil,
        showingOff: ts < state.showboatUntil,
      },
      {
        ...enemy,
        isEnemy: true,
        flash: ts < enemy.hitFlashUntil,
        down: state.carriedEnemy ? false : ts < enemy.downUntil,
        carried: state.carriedEnemy,
        showingOff: ts < state.showboatUntil,
      },
    ].sort((a, b) => a.x + a.z - (b.x + b.z));

    entities.forEach((f) => drawFighter(f, ts));

    if (state.ropeClimb && state.ropeClimb.phase === "perched") {
      const perch = project(player.x, player.z, CONFIG.ringHeight + 4.6);
      ctx.fillStyle = "#eaf7ff";
      ctx.font = "bold 16px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("SPACE = HOBO HAMMER", perch.x, perch.y - 14);
    }

    drawPopups();
  }

  function drawArenaBackground(ts) {
    const horizonY = canvas.height * 0.34;
    const pulse = (Math.sin(ts * 0.003) + 1) * 0.5;

    // Crowd bands
    for (let row = 0; row < 3; row += 1) {
      const y = horizonY + row * 26;
      const alpha = 0.2 + row * 0.08;
      ctx.fillStyle = `rgba(18, 22, 30, ${alpha})`;
      ctx.fillRect(0, y, canvas.width, 28);

      for (let i = 0; i < 130; i += 1) {
        const x = (i / 129) * canvas.width;
        const bob = Math.sin(ts * 0.004 + i * 0.4 + row) * 1.5;
        ctx.fillStyle = `rgba(${120 + ((i * 17) % 90)}, ${110 + ((i * 29) % 80)}, ${150 + ((i * 37) % 80)}, 0.45)`;
        ctx.beginPath();
        ctx.arc(x, y + 7 + bob, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Light rigs / banners
    ctx.fillStyle = "rgba(230,245,255,0.08)";
    ctx.fillRect(canvas.width * 0.1, horizonY - 28, canvas.width * 0.8, 5);
    ctx.fillStyle = `rgba(255,238,155,${0.1 + pulse * 0.12})`;
    ctx.fillRect(canvas.width * 0.18, horizonY - 23, 80, 3);
    ctx.fillRect(canvas.width * 0.42, horizonY - 23, 110, 3);
    ctx.fillRect(canvas.width * 0.73, horizonY - 23, 90, 3);
  }

  function drawRing() {
    const h = CONFIG.ringHeight;
    const s = CONFIG.arenaHalfSize;
    const top = [project(-s, -s, h), project(s, -s, h), project(s, s, h), project(-s, s, h)];
    const base = [project(-s, -s, 0), project(s, -s, 0), project(s, s, 0), project(-s, s, 0)];

    fillQuad(base[0], base[1], top[1], top[0], "#4d5267");
    fillQuad(base[1], base[2], top[2], top[1], "#43485c");
    fillQuad(base[2], base[3], top[3], top[2], "#3b4052");
    fillQuad(base[3], base[0], top[0], top[3], "#454b60");

    fillPoly(top, "#c9cfdf");
    strokePoly(top, "#f6f8ff", 2.2);

    const inset = 1.6;
    const inner = [
      project(-s + inset, -s + inset, h + 0.02),
      project(s - inset, -s + inset, h + 0.02),
      project(s - inset, s - inset, h + 0.02),
      project(-s + inset, s - inset, h + 0.02),
    ];
    fillPoly(inner, "#b9c0d1");

    const postHeight = 4.2;
    const corners3d = [
      [-s, -s],
      [s, -s],
      [s, s],
      [-s, s],
    ];
    for (const [x, z] of corners3d) {
      const p0 = project(x, z, h);
      const p1 = project(x, z, h + postHeight);
      ctx.strokeStyle = "#181a22";
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }

    const ropeHeights = [h + 1.2, h + 2.1, h + 3.0];
    for (const rh of ropeHeights) {
      const r = [project(-s, -s, rh), project(s, -s, rh), project(s, s, rh), project(-s, s, rh)];
      strokePoly(r, "rgba(245,248,255,0.92)", 2);
      strokePoly(r, "rgba(96,106,133,0.45)", 4.2);
    }
  }

  function drawFighter(f, ts) {
    const ropeLift = !f.isEnemy && state.ropeClimb ? CONFIG.ringHeight + (state.ropeClimb.phase === "perched" ? 2.9 : 1.7) : 0;
    const hammerArc = !f.isEnemy && state.hoboHammer ? Math.sin(Math.min(1, Math.max(0, (ts - state.hoboHammer.startedAt) / (state.hoboHammer.landsAt - state.hoboHammer.startedAt))) * Math.PI) * 4.2 : 0;
    const yBoost = ropeLift + hammerArc + (f.carried ? 2.2 : f.down ? -0.65 : 0);
    const p = project(f.x, f.z, f.yBob + yBoost);

    const scale = f.isEnemy ? 1 : CONFIG.playerScale;
    const speed = Math.hypot(f.vx, f.vz);
    const maxSpeed = state.isRunning && !f.isEnemy ? CONFIG.maxRunSpeed : CONFIG.maxWalkSpeed;
    const moveIntensity = Math.min(1, speed / Math.max(0.001, maxSpeed));
    const gaitRate = (state.isRunning && !f.isEnemy ? 18 : 11) * (0.35 + moveIntensity * 0.9);
    const gaitPhase = ts * 0.001 * gaitRate;

    let swing = Math.sin(gaitPhase) * 0.6 * moveIntensity;
    let swingOpp = Math.sin(gaitPhase + Math.PI) * 0.6 * moveIntensity;
    let kneeBendA = Math.max(0, Math.sin(gaitPhase)) * 0.32 * moveIntensity;
    let kneeBendB = Math.max(0, Math.sin(gaitPhase + Math.PI)) * 0.32 * moveIntensity;

    if (f.showingOff && !f.down) {
      const dancePhase = ts * 0.012;
      swing = Math.sin(dancePhase) * 0.9;
      swingOpp = Math.sin(dancePhase + Math.PI) * 0.9;
      kneeBendA = 0.22 + Math.max(0, Math.sin(dancePhase)) * 0.2;
      kneeBendB = 0.22 + Math.max(0, Math.sin(dancePhase + Math.PI)) * 0.2;
    }

    const anim = f.isEnemy ? state.enemyAttackAnim : state.playerAttackAnim;
    const attackPhase = anim ? Math.sin(Math.min(1, anim.phase) * Math.PI) : 0;
    const punchBoost = anim && anim.type === "punch" ? attackPhase * 1.35 : 0;
    const kickBoost = anim && anim.type === "kick" ? attackPhase * 1.55 : 0;

    const torsoW = 26 * scale;
    const torsoH = 42 * scale;
    const neckH = 4 * scale;
    const headR = 9 * scale;

    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 8 * scale, 20 * scale, 7.2 * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fill();

    ctx.save();
    ctx.translate(p.x, p.y - 42 * scale);
    if (f.down) ctx.rotate(-0.9);

    // Legs (back then front for cheap depth layering)
    drawLeg(-6 * scale, 35 * scale, 0.24 + swingOpp * 0.7 + kickBoost * 0.2, 0.1 + kneeBendB, "#252525", scale);
    drawLeg(6 * scale, 35 * scale, 0.24 + swing * 0.7 - kickBoost * 1.2, 0.1 + kneeBendA + kickBoost * 0.35, "#141414", scale);

    // Torso
    ctx.fillStyle = f.flash ? "#ffd54f" : f.color;
    roundRect(ctx, -torsoW / 2, -2, torsoW, torsoH, 8);
    ctx.fill();

    // Shirt accent + zigzag detail
    ctx.fillStyle = f.accent;
    ctx.fillRect(-torsoW / 2, 16, torsoW, 4);
    if (f.hasCharlieBrownShirt && !f.flash) {
      drawCharlieBrownZigzag(-torsoW / 2, torsoW, torsoH, 0.8);
    }

    // Arms
    drawArm(-13 * scale, 8 * scale, -0.16 + swing * 0.6, 0.16, "#e4bf98", punchBoost * 0.25, scale);
    drawArm(13 * scale, 8 * scale, 0.16 + swingOpp * 0.6 + punchBoost * 1.45, 0.18 + punchBoost * 0.2, "#e4bf98", punchBoost, scale);

    // Neck + head
    ctx.fillStyle = "#ddb78f";
    roundRect(ctx, -3 * scale, -6 * scale, 6 * scale, neckH + 2 * scale, 2 * scale);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, -12 * scale, headR, 0, Math.PI * 2);
    ctx.fillStyle = "#e5c39f";
    ctx.fill();

    drawFace(f, headR, scale);
    if (f.hasDreads) drawDreads(headR, f.hairColor, 0.86 * scale);

    ctx.restore();
  }

  function drawArm(shoulderX, shoulderY, upperAngle, lowerAngle, skinColor, extension = 0, scale = 1) {
    ctx.save();
    ctx.translate(shoulderX, shoulderY);
    ctx.rotate(upperAngle);

    ctx.fillStyle = skinColor;
    roundRect(ctx, -2.4 * scale, 0, 4.8 * scale, (12 + extension * 5) * scale, 2 * scale);
    ctx.fill();

    ctx.translate(0, (10 + extension * 4) * scale);
    ctx.rotate(lowerAngle);
    roundRect(ctx, -2.2 * scale, 0, 4.4 * scale, (11 + extension * 4) * scale, 2 * scale);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, (12 + extension * 3) * scale, 2.5 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawLeg(hipX, hipY, upperAngle, lowerAngle, color, scale = 1) {
    ctx.save();
    ctx.translate(hipX, hipY);
    ctx.rotate(upperAngle);

    ctx.fillStyle = color;
    roundRect(ctx, -2.8 * scale, 0, 5.6 * scale, 14 * scale, 2.2 * scale);
    ctx.fill();

    ctx.translate(0, 13 * scale);
    ctx.rotate(lowerAngle);
    roundRect(ctx, -2.5 * scale, 0, 5 * scale, 13 * scale, 2 * scale);
    ctx.fill();

    ctx.fillStyle = "#111";
    roundRect(ctx, -4.2 * scale, 11.6 * scale, 8.4 * scale, 3.8 * scale, 1.2 * scale);
    ctx.fill();
    ctx.restore();
  }

  function drawFace(f, headR, scale = 1) {
    const eyeY = -13.5 * scale;
    ctx.fillStyle = "#1a1a1a";
    ctx.beginPath();
    ctx.arc(-3.1 * scale, eyeY, 1.1 * scale, 0, Math.PI * 2);
    ctx.arc(3.1 * scale, eyeY, 1.1 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#7a3f2c";
    ctx.lineWidth = 1.2 * scale;
    ctx.beginPath();
    ctx.moveTo(-2.4 * scale, -9.3 * scale);
    ctx.quadraticCurveTo(0, -7.6 * scale, 2.4 * scale, -9.3 * scale);
    ctx.stroke();

    // tiny brow line gives a more human/animated expression
    ctx.strokeStyle = "rgba(35,24,18,0.7)";
    ctx.lineWidth = 1 * scale;
    ctx.beginPath();
    ctx.moveTo(-5.1 * scale, -15.2 * scale);
    ctx.lineTo(-1.5 * scale, -15.7 * scale);
    ctx.moveTo(1.5 * scale, -15.7 * scale);
    ctx.lineTo(5.1 * scale, -15.2 * scale);
    ctx.stroke();

    // simple hairline for non-dread fighter so they look less like clay potatoes
    if (!f.hasDreads) {
      ctx.strokeStyle = f.hairColor;
      ctx.lineWidth = 2.2 * scale;
      ctx.beginPath();
      ctx.arc(0, -12.8 * scale, headR - 0.8 * scale, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
    }
  }

  function drawDroppedFood() {
    for (const food of state.droppedFoods) {
      const fade = Math.max(0.25, food.life / CONFIG.droppedFoodLifetimeSec);
      const p = project(food.x, food.z, 1.95);

      ctx.save();
      ctx.globalAlpha = fade;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 7, 10, 4, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.fill();

      drawFoodItem(food.type, p.x, p.y);
      ctx.restore();
    }
  }

  function drawFoodItem(type, x, y) {
    if (type === "burger") {
      drawBurger(x, y);
      return;
    }

    if (type === "hotdog") {
      drawHotdog(x, y);
      return;
    }

    if (type === "pizza") {
      drawPizza(x, y);
      return;
    }

    drawFries(x, y);
  }

  function drawBurger(x, y) {
    ctx.fillStyle = "#b87333";
    roundRect(ctx, x - 8, y - 5, 16, 6, 3);
    ctx.fill();

    ctx.fillStyle = "#6a3f22";
    roundRect(ctx, x - 7, y - 1, 14, 4, 2);
    ctx.fill();

    ctx.fillStyle = "#7fcf67";
    roundRect(ctx, x - 7, y + 2, 14, 2.5, 1.2);
    ctx.fill();

    ctx.fillStyle = "#d89642";
    roundRect(ctx, x - 8, y + 3.5, 16, 5.5, 3);
    ctx.fill();
  }

  function drawHotdog(x, y) {
    ctx.fillStyle = "#e0a866";
    roundRect(ctx, x - 9, y - 3.5, 18, 7, 3.2);
    ctx.fill();

    ctx.fillStyle = "#8f3f2a";
    roundRect(ctx, x - 7.2, y - 2, 14.4, 4, 2);
    ctx.fill();

    ctx.strokeStyle = "#e2c14f";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x - 5.5, y + 0.5);
    ctx.quadraticCurveTo(x - 1.2, y + 2.8, x + 2.5, y + 0.8);
    ctx.quadraticCurveTo(x + 5, y -0.5, x + 6.2, y + 1.2);
    ctx.stroke();
  }

  function drawPizza(x, y) {
    ctx.beginPath();
    ctx.moveTo(x - 8, y - 5);
    ctx.lineTo(x + 8, y - 5);
    ctx.lineTo(x, y + 8);
    ctx.closePath();
    ctx.fillStyle = "#f0cc72";
    ctx.fill();

    ctx.fillStyle = "#ce6a3d";
    ctx.fillRect(x - 8, y - 5.8, 16, 2.2);

    ctx.fillStyle = "#bf2f2f";
    ctx.beginPath();
    ctx.arc(x - 3, y - 1, 1.5, 0, Math.PI * 2);
    ctx.arc(x + 2.8, y + 0.8, 1.5, 0, Math.PI * 2);
    ctx.arc(x, y + 3.3, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawFries(x, y) {
    ctx.fillStyle = "#d63a33";
    roundRect(ctx, x - 6.5, y - 1.2, 13, 9.5, 2.5);
    ctx.fill();

    const fryXs = [-4.2, -1.6, 0.8, 3.2];
    for (const fx of fryXs) {
      ctx.fillStyle = "#f4d063";
      roundRect(ctx, x + fx, y - 6.8, 2.1, 7.2, 0.8);
      ctx.fill();
    }
  }

  function drawPopups() {
    for (const p of state.popups) {
      const pos = project(p.x, p.z, 4.2 + p.rise);
      const alpha = Math.min(1, p.life / 2.8);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "bold 22px Impact, Arial Black, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#111";
      ctx.strokeText(p.text, pos.x, pos.y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, pos.x, pos.y);
      ctx.restore();
    }
  }

  function drawCharlieBrownZigzag(xStart, bodyW, bodyH, scale) {
    const y = bodyH * 0.36;
    const step = Math.max(6, 9 * scale);
    const amp = Math.max(2.5, 4.5 * scale);

    ctx.strokeStyle = "#111111";
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(xStart, y);

    let x = xStart;
    let up = true;
    while (x <= xStart + bodyW + step) {
      x += step;
      ctx.lineTo(x, y + (up ? -amp : amp));
      up = !up;
    }
    ctx.stroke();
  }

  function drawDreads(headRadius, hairColor, scale) {
    const lockCount = 8;
    const startX = -headRadius * 0.95;
    const gap = (headRadius * 1.9) / (lockCount - 1);
    const topY = -12 * scale - headRadius * 0.95;

    ctx.strokeStyle = hairColor;
    ctx.lineWidth = Math.max(1.5, 2.4 * scale);
    ctx.lineCap = "round";

    for (let i = 0; i < lockCount; i += 1) {
      const x = startX + i * gap;
      const sway = (i % 2 === 0 ? 1 : -1) * 2.5 * scale;
      ctx.beginPath();
      ctx.moveTo(x, topY);
      ctx.quadraticCurveTo(x + sway, topY + 12 * scale, x + sway * 0.4, topY + 22 * scale);
      ctx.stroke();
    }
  }

  function fillQuad(a, b, c, d, color) {
    fillPoly([a, b, c, d], color);
  }

  function fillPoly(points, color) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function strokePoly(points, color, width) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function roundRect(context, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    context.beginPath();
    context.moveTo(x + rr, y);
    context.arcTo(x + w, y, x + w, y + h, rr);
    context.arcTo(x + w, y + h, x, y + h, rr);
    context.arcTo(x, y + h, x, y, rr);
    context.arcTo(x, y, x + w, y, rr);
    context.closePath();
  }

  function updateHud() {
    ui.health.textContent = `Health: ${Math.ceil(state.playerHealth)}`;
    ui.enemyHealth.textContent = `Opponent: ${Math.ceil(state.enemyHealth)}`;
    ui.hunger.innerHTML = `Stamina: <span class="${state.hunger < 25 ? "danger" : ""}">${Math.ceil(state.hunger)}</span>`;
    ui.food.textContent = `Food Collected: ${state.foodWon}`;
    if (ui.slamClock) {
      const left = state.slamLaydownUntil > performance.now() ? Math.ceil((state.slamLaydownUntil - performance.now()) / 1000) : "--";
      ui.slamClock.textContent = `Slam Laydown: ${left}`;
    }
  }
})();
