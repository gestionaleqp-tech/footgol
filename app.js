window.addEventListener('error', (e) => {
  const box = document.getElementById('error-box');
  box.style.display = 'block';
  box.textContent = 'Errore: ' + (e.message || e.error);
});

if (typeof THREE === 'undefined') {
  const box = document.getElementById('error-box');
  box.style.display = 'block';
  box.textContent = 'Impossibile caricare Three.js dal CDN.';
  throw new Error('THREE non definito');
}

// --- COSTANTI CAMPO ---
const FIELD_W = 100;
const FIELD_H = 64;
const GOAL_W = 14;
const GOAL_DEPTH = 4;
const HALF_W = FIELD_W / 2;
const HALF_H = FIELD_H / 2;
const BASE_BALL_RADIUS = 0.85;

// --- SCENA, CAMERA, RENDERER ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1622);
scene.fog = new THREE.Fog(0x0b1622, 85, 190);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 300);
camera.position.set(0, 48, 56);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

// --- LUCI ---
scene.add(new THREE.AmbientLight(0xffffff, 0.7));
const sun = new THREE.DirectionalLight(0xffffff, 1.1);
sun.position.set(30, 60, 40);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -65;
sun.shadow.camera.right = 65;
sun.shadow.camera.top = 50;
sun.shadow.camera.bottom = -50;
scene.add(sun);

// --- CAMPO ---
function createPitch() {
  const pitchCanvas = document.createElement('canvas');
  pitchCanvas.width = 1024;
  pitchCanvas.height = 640;
  const ctx = pitchCanvas.getContext('2d');

  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1f7a3d' : '#1b6b35';
    ctx.fillRect((i * 1024) / 12, 0, 1024 / 12 + 1, 640);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 1004, 620);
  ctx.beginPath();
  ctx.moveTo(512, 10);
  ctx.lineTo(512, 630);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(512, 320, 80, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeRect(10, 170, 150, 300);
  ctx.strokeRect(864, 170, 150, 300);

  const pitchTex = new THREE.CanvasTexture(pitchCanvas);
  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(FIELD_W, FIELD_H),
    new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.9 })
  );
  pitch.rotation.x = -Math.PI / 2;
  pitch.receiveShadow = true;
  scene.add(pitch);
}

// --- PORTE ---
function createGoal(xSide) {
  const group = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
  const netMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, wireframe: true, transparent: true, opacity: 0.45 });

  const postGeo = new THREE.CylinderGeometry(0.28, 0.28, 4.5, 8);
  const p1 = new THREE.Mesh(postGeo, postMat);
  p1.position.set(xSide * HALF_W, 2.25, -GOAL_W / 2);
  const p2 = new THREE.Mesh(postGeo, postMat);
  p2.position.set(xSide * HALF_W, 2.25, GOAL_W / 2);
  const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, GOAL_W, 8), postMat);
  cross.rotation.x = Math.PI / 2;
  cross.position.set(xSide * HALF_W, 4.5, 0);

  const net = new THREE.Mesh(new THREE.BoxGeometry(GOAL_DEPTH, 4.5, GOAL_W), netMat);
  net.position.set(xSide * (HALF_W + GOAL_DEPTH / 2), 2.25, 0);

  group.add(p1, p2, cross, net);
  scene.add(group);
}

createPitch();
createGoal(-1);
createGoal(1);

// --- PALLA ---
const ballMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, emissive: 0x000000 });
const ball = new THREE.Mesh(new THREE.SphereGeometry(BASE_BALL_RADIUS, 20, 20), ballMat);
ball.castShadow = true;
ball.position.set(0, BASE_BALL_RADIUS, 0);
scene.add(ball);
const ballVel = new THREE.Vector3();

// --- PEDANE POWER-UP ---
const POWER_TYPES = [
  { id: 'turbo',  label: '⚡ TURBO!',           color: 0xfacc15, duration: 7 },
  { id: 'magnet', label: '🧲 PALLA MAGNETICA!', color: 0x22d3ee, duration: 7 },
  { id: 'giant',  label: '🔵 PALLA GIGANTE!',   color: 0xc084fc, duration: 8 },
  { id: 'fire',   label: '🔥 PALLA INFUOCATA!', color: 0xf97316, duration: 8 }
];

const padCoords = [
  [-18, -16], [18, 16], [-18, 16], [18, -16], [0, -22], [0, 22]
];
const pads = padCoords.map(([x, z], idx) => {
  const type = POWER_TYPES[idx % POWER_TYPES.length];
  const padMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.2, 0.25, 24),
    new THREE.MeshStandardMaterial({ color: type.color, emissive: type.color, emissiveIntensity: 0.65 })
  );
  padMesh.position.set(x, 0.13, z);
  scene.add(padMesh);
  return { mesh: padMesh, x, z, type, active: true, respawnTimer: 0 };
});

// --- GIOCATORI 11v11 ---
const formationOffsets = [
  [-45, 0],
  [-33, -18], [-33, -6], [-33, 6], [-33, 18],
  [-18, -20], [-18, -7], [-18, 7], [-18, 20],
  [-6, -9], [-6, 9]
];

const players = [];
const selectorRing = new THREE.Mesh(
  new THREE.RingGeometry(1.15, 1.55, 24),
  new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide })
);
selectorRing.rotation.x = -Math.PI / 2;
selectorRing.position.y = 0.08;
scene.add(selectorRing);

function createPlayer(team, homeX, homeZ, index) {
  const group = new THREE.Group();
  const bodyColor = team === 'blue' ? 0x0284c7 : 0xdc2626;
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 0.65, 2.0, 12),
    new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.45 })
  );
  body.position.y = 1.0;
  body.castShadow = true;

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.5, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.6 })
  );
  head.position.y = 2.4;
  head.castShadow = true;

  group.add(body, head);
  group.position.set(homeX, 0, homeZ);
  scene.add(group);

  players.push({
    team, index, mesh: group,
    homeX, homeZ,
    isGK: index === 0,
    vx: 0, vz: 0
  });
}

formationOffsets.forEach(([x, z], i) => {
  createPlayer('blue', x, z, i);
  createPlayer('red', -x, z, i);
});

// --- STATO GIOCO ---
let activePlayerIdx = 10;
let scoreBlue = 0;
let scoreRed = 0;
let activePower = null;
let goalFreeze = 0;
let ballScale = 1;

const scoreText = document.getElementById('score-text');
const powerBadge = document.getElementById('powerup-badge');
const goalBanner = document.getElementById('goal-banner');

function resetPositions() {
  ball.position.set(0, BASE_BALL_RADIUS * ballScale, 0);
  ballVel.set(0, 0, 0);
  players.forEach(p => {
    p.mesh.position.set(p.homeX, 0, p.homeZ);
    p.vx = 0;
    p.vz = 0;
  });
}

function showGoal(scoringTeam) {
  goalFreeze = 1.8;
  if (scoringTeam === 'blue') {
    scoreBlue++;
    goalBanner.style.color = '#38bdf8';
    goalBanner.textContent = 'GOL BLU!';
  } else {
    scoreRed++;
    goalBanner.style.color = '#f87171';
    goalBanner.textContent = 'GOL ROSSI!';
  }
  scoreText.textContent = `${scoreBlue} - ${scoreRed}`;
  goalBanner.classList.add('show');
  setTimeout(() => {
    goalBanner.classList.remove('show');
    resetPositions();
  }, 1700);
}

function activatePower(type, team) {
  activePower = { ...type, timer: type.duration, ownerTeam: team };
  powerBadge.style.display = 'block';
  powerBadge.style.borderColor = `#${type.color.toString(16).padStart(6, '0')}`;
  powerBadge.textContent = `${type.label} (${team === 'blue' ? 'BLU' : 'ROSSI'})`;
}

function updatePowerEffects(dt) {
  if (!activePower) {
    ballScale += (1 - ballScale) * Math.min(1, dt * 6);
    ball.scale.setScalar(ballScale);
    ballMat.emissive.setHex(0x000000);
    ballMat.color.setHex(0xffffff);
    return;
  }

  activePower.timer -= dt;
  powerBadge.textContent = `${activePower.label} ${activePower.timer.toFixed(1)}s`;

  if (activePower.id === 'giant') {
    ballScale += (2.4 - ballScale) * Math.min(1, dt * 6);
    ball.scale.setScalar(ballScale);
  } else {
    ballScale += (1 - ballScale) * Math.min(1, dt * 6);
    ball.scale.setScalar(ballScale);
  }

  if (activePower.id === 'fire') {
    ballMat.color.setHex(0xf97316);
    ballMat.emissive.setHex(0xdc2626);
    ballMat.emissiveIntensity = 0.8 + Math.sin(performance.now() * 0.02) * 0.3;
  } else {
    ballMat.emissive.setHex(0x000000);
    ballMat.color.setHex(0xffffff);
  }

  if (activePower.timer <= 0) {
    activePower = null;
    powerBadge.style.display = 'none';
  }
}

// --- CONTROLLI ---
const keys = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyQ' || e.code === 'Tab') {
    e.preventDefault();
    switchToClosestBlue();
  }
  if (e.code === 'Space') {
    e.preventDefault();
    tryKick(players[activePlayerIdx], true);
  }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

function switchToClosestBlue() {
  let best = activePlayerIdx;
  let bestDist = Infinity;
  players.forEach((p, idx) => {
    if (p.team !== 'blue') return;
    const d = p.mesh.position.distanceTo(ball.position);
    if (d < bestDist && idx !== activePlayerIdx) {
      bestDist = d;
      best = idx;
    }
  });
  activePlayerIdx = best;
}

function tryKick(p, isUserKick) {
  const dist = Math.hypot(ball.position.x - p.mesh.position.x, ball.position.z - p.mesh.position.z);
  const kickRange = 2.6 * ballScale;
  if (dist > kickRange) return;

  const isFire = activePower && activePower.id === 'fire' && activePower.ownerTeam === p.team;
  const targetGoalX = p.team === 'blue' ? HALF_W : -HALF_W;
  let dirX = ball.position.x - p.mesh.position.x;
  let dirZ = ball.position.z - p.mesh.position.z;

  if (isUserKick) {
    if (keys['ArrowUp'] || keys['KeyW']) dirZ -= 0.7;
    if (keys['ArrowDown'] || keys['KeyS']) dirZ += 0.7;
    if (keys['ArrowRight'] || keys['KeyD']) dirX += 0.9;
    if (keys['ArrowLeft'] || keys['KeyA']) dirX -= 0.9;
  } else {
    dirX = targetGoalX - ball.position.x;
    dirZ = (Math.random() - 0.5) * 8 - ball.position.z;
  }

  const len = Math.hypot(dirX, dirZ) || 1;
  const power = isFire ? 56 : (isUserKick ? 34 : 25);
  ballVel.x = (dirX / len) * power;
  ballVel.z = (dirZ / len) * power;
  ballVel.y = isFire ? 7 : 3;
}

// --- LOOP PRINCIPALE ---
let lastTime = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (goalFreeze > 0) {
    goalFreeze -= dt;
    renderer.render(scene, camera);
    return;
  }

  updatePowerEffects(dt);

  const userP = players[activePlayerIdx];
  const userTurbo = activePower && activePower.id === 'turbo' && activePower.ownerTeam === 'blue';
  const userSpeed = userTurbo ? 27 : 15;
  let mx = 0, mz = 0;
  if (keys['ArrowLeft'] || keys['KeyA']) mx -= 1;
  if (keys['ArrowRight'] || keys['KeyD']) mx += 1;
  if (keys['ArrowUp'] || keys['KeyW']) mz -= 1;
  if (keys['ArrowDown'] || keys['KeyS']) mz += 1;
  if (mx || mz) {
    const l = Math.hypot(mx, mz);
    userP.vx = (mx / l) * userSpeed;
    userP.vz = (mz / l) * userSpeed;
  } else {
    userP.vx *= 0.8;
    userP.vz *= 0.8;
  }

  if (activePower && activePower.id === 'magnet' && activePower.ownerTeam === 'blue') {
    const dx = userP.mesh.position.x + 1.8 - ball.position.x;
    const dz = userP.mesh.position.z - ball.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 16) {
      ballVel.x += dx * dt * 18;
      ballVel.z += dz * dt * 18;
    }
  }

  players.forEach((p, idx) => {
    if (idx === activePlayerIdx) return;
    const dBall = Math.hypot(ball.position.x - p.mesh.position.x, ball.position.z - p.mesh.position.z);
    const speed = p.isGK ? 10 : (activePower && activePower.id === 'turbo' && activePower.ownerTeam === p.team ? 18 : 11.5);

    let tx = p.homeX, tz = p.homeZ;
    if (p.isGK) {
      tx = p.homeX;
      tz = Math.max(-GOAL_W / 2 + 1, Math.min(GOAL_W / 2 - 1, ball.position.z));
    } else if (dBall < 18) {
      tx = ball.position.x;
      tz = ball.position.z;
    } else {
      tx = p.homeX + (ball.position.x * 0.28);
      tz = p.homeZ + (ball.position.z * 0.22);
    }

    const dx = tx - p.mesh.position.x;
    const dz = tz - p.mesh.position.z;
    const dl = Math.hypot(dx, dz);
    if (dl > 0.6) {
      p.vx = (dx / dl) * speed;
      p.vz = (dz / dl) * speed;
    } else {
      p.vx *= 0.85;
      p.vz *= 0.85;
    }

    if (dBall < 1.9 * ballScale && Math.random() < 0.08) {
      tryKick(p, false);
    }
  });

  players.forEach(p => {
    p.mesh.position.x = Math.max(-HALF_W + 1, Math.min(HALF_W - 1, p.mesh.position.x + p.vx * dt));
    p.mesh.position.z = Math.max(-HALF_H + 1, Math.min(HALF_H - 1, p.mesh.position.z + p.vz * dt));

    const dx = ball.position.x - p.mesh.position.x;
    const dz = ball.position.z - p.mesh.position.z;
    const dist = Math.hypot(dx, dz);
    const minDist = 0.8 + BASE_BALL_RADIUS * ballScale;
    if (dist < minDist && dist > 0.001) {
      const nx = dx / dist, nz = dz / dist;
      ball.position.x = p.mesh.position.x + nx * minDist;
      ball.position.z = p.mesh.position.z + nz * minDist;
      ballVel.x += nx * 8 + p.vx * 0.45;
      ballVel.z += nz * 8 + p.vz * 0.45;
    }

    pads.forEach(pad => {
      if (!pad.active) return;
      const dp = Math.hypot(p.mesh.position.x - pad.x, p.mesh.position.z - pad.z);
      if (dp < 2.6) {
        pad.active = false;
        pad.respawnTimer = 10;
        pad.mesh.visible = false;
        activatePower(pad.type, p.team);
      }
    });
  });

  pads.forEach(pad => {
    if (pad.active) {
      pad.mesh.rotation.y += dt * 1.5;
      pad.mesh.position.y = 0.13 + Math.sin(now * 0.005 + pad.x) * 0.06;
    } else {
      pad.respawnTimer -= dt;
      if (pad.respawnTimer <= 0) {
        pad.active = true;
        pad.mesh.visible = true;
      }
    }
  });

  ballVel.y -= 18 * dt;
  ball.position.addScaledVector(ballVel, dt);
  const r = BASE_BALL_RADIUS * ballScale;

  if (ball.position.y < r) {
    ball.position.y = r;
    ballVel.y *= -0.45;
    if (Math.abs(ballVel.y) < 0.8) ballVel.y = 0;
  }

  ballVel.x *= Math.pow(0.28, dt);
  ballVel.z *= Math.pow(0.28, dt);

  if (Math.abs(ball.position.z) > HALF_H - r) {
    ball.position.z = Math.sign(ball.position.z) * (HALF_H - r);
    ballVel.z *= -0.75;
  }

  const inGoalMouth = Math.abs(ball.position.z) < GOAL_W / 2 - 0.3;
  if (ball.position.x > HALF_W - r) {
    if (inGoalMouth) {
      showGoal('blue');
    } else {
      ball.position.x = HALF_W - r;
      ballVel.x *= -0.75;
    }
  } else if (ball.position.x < -HALF_W + r) {
    if (inGoalMouth) {
      showGoal('red');
    } else {
      ball.position.x = -HALF_W + r;
      ballVel.x *= -0.75;
    }
  }

  selectorRing.position.x = userP.mesh.position.x;
  selectorRing.position.z = userP.mesh.position.z;

  camera.position.x += (ball.position.x * 0.45 - camera.position.x) * dt * 3;
  camera.position.z += (ball.position.z * 0.35 + 56 - camera.position.z) * dt * 3;
  camera.lookAt(ball.position.x * 0.35, 0, ball.position.z * 0.25);

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

requestAnimationFrame(animate);
