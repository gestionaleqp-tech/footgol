window.addEventListener('error', (e) => {
  const box = document.getElementById('error-box');
  box.style.display = 'block';
  box.textContent = 'Errore: ' + (e.message || e.error);
});

// --- CARTE ---
const CARDS = [
  { id: 'knight',   name: 'Cavaliere', emoji: '⚔️', cost: 3, hp: 160, dmg: 22, speed: 5.5, range: 2.2, atkRate: 0.9, radius: 1.0, color: 0x38bdf8 },
  { id: 'archer',   name: 'Arciere',   emoji: '🏹', cost: 3, hp: 80,  dmg: 16, speed: 5.0, range: 9.5, atkRate: 1.0, radius: 0.75, color: 0x22d3ee },
  { id: 'giant',    name: 'Gigante',   emoji: '🛡️', cost: 5, hp: 420, dmg: 38, speed: 3.1, range: 2.6, atkRate: 1.4, radius: 1.5, color: 0xf59e0b, targetTowersOnly: true },
  { id: 'fireball', name: 'Fuoco',     emoji: '🔥', cost: 4, isSpell: true, dmg: 120, aoe: 6.5 }
];

// --- COSTANTI ARENA ---
const ARENA_W = 36;  // X: -18..+18
const ARENA_L = 56;  // Z: -28..+28 (Blu in basso +Z, Rossi in alto -Z)
const HALF_W = ARENA_W / 2;
const HALF_L = ARENA_L / 2;

// --- SCENA & CAMERA ---
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1e3a24);
scene.fog = new THREE.Fog(0x1e3a24, 55, 115);

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(0, 44, 34);
camera.lookAt(0, 0, 2);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

scene.add(new THREE.AmbientLight(0xffffff, 0.65));
const sun = new THREE.DirectionalLight(0xffffff, 1.15);
sun.position.set(22, 48, 25);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -35; sun.shadow.camera.right = 35;
sun.shadow.camera.top = 40; sun.shadow.camera.bottom = -40;
scene.add(sun);

// --- COSTRUZIONE ARENA ---
const ground = new THREE.Mesh(
  new THREE.BoxGeometry(ARENA_W, 1, ARENA_L),
  new THREE.MeshStandardMaterial({ color: 0x3b8c3e, roughness: 0.9 })
);
ground.position.y = -0.5;
ground.receiveShadow = true;
scene.add(ground);

// Fiume centrale
const river = new THREE.Mesh(
  new THREE.BoxGeometry(ARENA_W + 0.2, 0.2, 4.5),
  new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.2, metalness: 0.1 })
);
river.position.y = 0.02;
scene.add(river);

// Due ponti
function createBridge(x) {
  const bridge = new THREE.Mesh(
    new THREE.BoxGeometry(5.5, 0.45, 6.2),
    new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 })
  );
  bridge.position.set(x, 0.15, 0);
  bridge.receiveShadow = true;
  bridge.castShadow = true;
  scene.add(bridge);
}
createBridge(-9);
createBridge(9);

// Muri laterali
const wallMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8 });
[-HALF_W - 0.6, HALF_W + 0.6].forEach(x => {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, ARENA_L), wallMat);
  wall.position.set(x, 1.1, 0);
  wall.castShadow = true;
  scene.add(wall);
});

// Alberi decorativi fuori arena
function addTree(x, z) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.55, 2.2, 6),
    new THREE.MeshStandardMaterial({ color: 0x78350f })
  );
  trunk.position.y = 1.1;
  const crown = new THREE.Mesh(
    new THREE.ConeGeometry(2.2, 4.5, 7),
    new THREE.MeshStandardMaterial({ color: 0x166534 })
  );
  crown.position.y = 3.8;
  crown.castShadow = true;
  g.add(trunk, crown);
  g.position.set(x, 0, z);
  scene.add(g);
}
for (let z = -24; z <= 24; z += 12) {
  addTree(-HALF_W - 5.5, z);
  addTree(HALF_W + 5.5, z);
}

// --- BARRA VITA 3D ---
function createHPBar(width) {
  const group = new THREE.Group();
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(width, 0.48),
    new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
  );
  const fg = new THREE.Mesh(
    new THREE.PlaneGeometry(width - 0.1, 0.34),
    new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide })
  );
  fg.position.z = 0.02;
  group.add(bg, fg);
  group.lookAt(camera.position);
  return { group, fg, width: width - 0.1 };
}

function updateHPBar(hpBar, ratio) {
  const r = Math.max(0, Math.min(1, ratio));
  hpBar.fg.scale.x = r;
  hpBar.fg.position.x = -((1 - r) * hpBar.width) / 2;
  hpBar.fg.material.color.setHex(r > 0.5 ? 0x22c55e : (r > 0.25 ? 0xfacc15 : 0xef4444));
  hpBar.group.lookAt(camera.position);
}

// --- TORRI ---
const towers = [];
function createTower(team, x, z, isKing = false) {
  const group = new THREE.Group();
  const size = isKing ? 3.8 : 2.8;
  const height = isKing ? 6.2 : 4.8;
  const maxHp = isKing ? 900 : 500;

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(size, height, size),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 })
  );
  base.position.y = height / 2;
  base.castShadow = true;

  const roofColor = team === 'blue' ? 0x0284c7 : 0xdc2626;
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(size * 0.78, 2.4, 4),
    new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.5 })
  );
  roof.rotation.y = Math.PI / 4;
  roof.position.y = height + 1.2;
  roof.castShadow = true;

  const hpBar = createHPBar(isKing ? 4.6 : 3.4);
  hpBar.group.position.set(0, height + 3.4, 0);

  group.add(base, roof, hpBar.group);
  group.position.set(x, 0, z);
  scene.add(group);

  towers.push({
    team, isKing, x, z, mesh: group, hpBar,
    hp: maxHp, maxHp, range: isKing ? 14 : 13,
    dmg: isKing ? 28 : 20, atkRate: 0.9, atkTimer: 0, alive: true
  });
}

createTower('blue', -9, 17, false);
createTower('blue',  9, 17, false);
createTower('blue',  0, 22, true);
createTower('red',  -9, -17, false);
createTower('red',   9, -17, false);
createTower('red',   0, -22, true);

// --- TRUPPE & PROIETTILI ---
const units = [];
const projectiles = [];
const effects = [];

function spawnUnit(team, card, x, z) {
  const group = new THREE.Group();
  const bodyColor = team === 'blue' ? card.color : 0xef4444;
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(card.radius * 0.65, card.radius * 0.75, card.radius * 2.1, 10),
    new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.5 })
  );
  body.position.y = card.radius * 1.05;
  body.castShadow = true;

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(card.radius * 0.55, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xfde68a })
  );
  head.position.y = card.radius * 2.35;
  head.castShadow = true;

  const hpBar = createHPBar(card.radius * 2.4);
  hpBar.group.position.set(0, card.radius * 3.4, 0);

  group.add(body, head, hpBar.group);
  group.position.set(x, 0, z);
  scene.add(group);

  units.push({
    team, card, mesh: group, hpBar,
    hp: card.hp, maxHp: card.hp,
    atkTimer: 0, alive: true
  });
}

function spawnProjectile(fromX, fromY, fromZ, target, dmg, color) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.38, 8, 8),
    new THREE.MeshBasicMaterial({ color })
  );
  mesh.position.set(fromX, fromY, fromZ);
  scene.add(mesh);
  projectiles.push({ mesh, target, dmg, speed: 26 });
}

function spawnFireballEffect(x, z, aoe) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.5, aoe, 32),
    new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(x, 0.2, z);
  scene.add(ring);
  effects.push({ mesh: ring, life: 0.45, maxLife: 0.45 });
}

function castFireball(team, x, z, card) {
  spawnFireballEffect(x, z, card.aoe);
  units.forEach(u => {
    if (u.alive && u.team !== team && Math.hypot(u.mesh.position.x - x, u.mesh.position.z - z) <= card.aoe) {
      damageEntity(u, card.dmg);
    }
  });
  towers.forEach(t => {
    if (t.alive && t.team !== team && Math.hypot(t.x - x, t.z - z) <= card.aoe + 1.5) {
      damageEntity(t, Math.round(card.dmg * 0.65));
    }
  });
}

function damageEntity(ent, dmg) {
  if (!ent.alive) return;
  ent.hp -= dmg;
  if (ent.hp <= 0) {
    ent.alive = false;
    ent.mesh.visible = false;
    if (ent.isKing) endGame(ent.team === 'red');
    updateCrowns();
  }
}

// --- STATO GIOCO & HUD ---
let blueElixir = 5;
let redElixir = 4;
let selectedCardIdx = 0;
let timeLeft = 180;
let gameOver = false;
let enemySpawnTimer = 2.5;

const cardsContainer = document.getElementById('cards');
const elixirFill = document.getElementById('elixir-fill');
const elixirText = document.getElementById('elixir-text');
const timerEl = document.getElementById('timer');

function renderCardsUI() {
  cardsContainer.innerHTML = '';
  CARDS.forEach((c, idx) => {
    const el = document.createElement('div');
    el.className = 'card' + (idx === selectedCardIdx ? ' selected' : '') + (blueElixir < c.cost ? ' disabled' : '');
    el.innerHTML = `<div class="card-emoji">${c.emoji}</div><div class="card-name">${c.name}</div><div class="card-cost">${c.cost}</div>`;
    el.onclick = (e) => {
      e.stopPropagation();
      selectedCardIdx = idx;
      renderCardsUI();
    };
    cardsContainer.appendChild(el);
  });
}
renderCardsUI();

window.addEventListener('keydown', (e) => {
  if (['1', '2', '3', '4'].includes(e.key)) {
    selectedCardIdx = parseInt(e.key, 10) - 1;
    renderCardsUI();
  }
});

function updateCrowns() {
  const redDestroyed = towers.filter(t => t.team === 'red' && !t.alive).length;
  const blueDestroyed = towers.filter(t => t.team === 'blue' && !t.alive).length;
  document.getElementById('blue-crowns').textContent = redDestroyed;
  document.getElementById('red-crowns').textContent = blueDestroyed;
}

function endGame(blueWon) {
  if (gameOver) return;
  gameOver = true;
  const banner = document.getElementById('end-banner');
  const title = document.getElementById('end-title');
  title.textContent = blueWon ? 'VITTORIA! 👑' : 'SCONFITTA!';
  title.style.color = blueWon ? '#38bdf8' : '#f87171';
  banner.style.display = 'flex';
}

// --- CLICK SULL'ARENA (RAYCAST) ---
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (gameOver) return;
  const card = CARDS[selectedCardIdx];
  if (blueElixir < card.cost) return;

  mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(mouse, camera);

  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(groundPlane, hit)) return;
  if (Math.abs(hit.x) > HALF_W - 1 || Math.abs(hit.z) > HALF_L - 1) return;

  if (card.isSpell) {
    blueElixir -= card.cost;
    castFireball('blue', hit.x, hit.z, card);
    renderCardsUI();
  } else if (hit.z > 2.2) {
    // Puoi schierare truppe solo nella tua metà campo
    blueElixir -= card.cost;
    spawnUnit('blue', card, hit.x, hit.z);
    renderCardsUI();
  }
});

// --- IA RICERCA BERSAGLIO ---
function findTarget(unit) {
  let best = null;
  let bestDist = Infinity;

  if (!unit.card.targetTowersOnly) {
    units.forEach(other => {
      if (!other.alive || other.team === unit.team) return;
      const d = Math.hypot(other.mesh.position.x - unit.mesh.position.x, other.mesh.position.z - unit.mesh.position.z);
      if (d < bestDist && d < 14) {
        bestDist = d;
        best = { ent: other, x: other.mesh.position.x, z: other.mesh.position.z };
      }
    });
  }

  if (!best) {
    towers.forEach(t => {
      if (!t.alive || t.team === unit.team) return;
      const d = Math.hypot(t.x - unit.mesh.position.x, t.z - unit.mesh.position.z);
      if (d < bestDist) {
        bestDist = d;
        best = { ent: t, x: t.x, z: t.z };
      }
    });
  }
  return best;
}

// --- LOOP PRINCIPALE ---
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (gameOver) { renderer.render(scene, camera); return; }

  // Timer & Elisir
  timeLeft = Math.max(0, timeLeft - dt);
  const mins = String(Math.floor(timeLeft / 60)).padStart(2, '0');
  const secs = String(Math.floor(timeLeft % 60)).padStart(2, '0');
  timerEl.textContent = `${mins}:${secs}`;
  if (timeLeft <= 0) {
    const b = parseInt(document.getElementById('blue-crowns').textContent, 10);
    const r = parseInt(document.getElementById('red-crowns').textContent, 10);
    endGame(b >= r);
  }

  const rate = timeLeft < 60 ? 0.72 : 0.42; // Elisir doppio nell'ultimo minuto!
  blueElixir = Math.min(10, blueElixir + rate * dt);
  redElixir = Math.min(10, redElixir + rate * dt * 0.92);
  elixirFill.style.width = `${(blueElixir / 10) * 100}%`;
  elixirText.textContent = `${Math.floor(blueElixir)} / 10`;

  // IA nemica
  enemySpawnTimer -= dt;
  if (enemySpawnTimer <= 0) {
    const affordable = CARDS.filter(c => !c.isSpell && c.cost <= redElixir);
    if (affordable.length > 0) {
      const choice = affordable[Math.floor(Math.random() * affordable.length)];
      const laneX = Math.random() < 0.5 ? -9 : 9;
      redElixir -= choice.cost;
      spawnUnit('red', choice, laneX + (Math.random() - 0.5) * 3, -14);
      enemySpawnTimer = 2.4 + Math.random() * 1.8;
    } else {
      enemySpawnTimer = 0.8;
    }
  }

  // Aggiorna Truppe
  units.forEach(u => {
    if (!u.alive) return;
    updateHPBar(u.hpBar, u.hp / u.maxHp);
    const target = findTarget(u);
    if (!target) return;

    const dx = target.x - u.mesh.position.x;
    const dz = target.z - u.mesh.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist <= u.card.range) {
      u.atkTimer -= dt;
      if (u.atkTimer <= 0) {
        u.atkTimer = u.card.atkRate;
        if (u.card.range > 4) {
          spawnProjectile(u.mesh.position.x, 1.8, u.mesh.position.z, target.ent, u.card.dmg, u.team === 'blue' ? 0x38bdf8 : 0xf87171);
        } else {
          damageEntity(target.ent, u.card.dmg);
        }
      }
    } else {
      // Attraversa il ponte più vicino se deve passare il fiume
      let moveX = target.x;
      let moveZ = target.z;
      const crossingRiver = (u.mesh.position.z > 2 && target.z < -2) || (u.mesh.position.z < -2 && target.z > 2);
      if (crossingRiver) {
        const bridgeX = u.mesh.position.x < 0 ? -9 : 9;
        if (Math.abs(u.mesh.position.x - bridgeX) > 2.2) {
          moveX = bridgeX;
          moveZ = u.mesh.position.z > 0 ? 1.5 : -1.5;
        }
      }
      const mdx = moveX - u.mesh.position.x;
      const mdz = moveZ - u.mesh.position.z;
      const ml = Math.hypot(mdx, mdz) || 1;
      u.mesh.position.x += (mdx / ml) * u.card.speed * dt;
      u.mesh.position.z += (mdz / ml) * u.card.speed * dt;
    }
  });

  // Aggiorna Torri (sparano ai nemici a portata)
  towers.forEach(t => {
    if (!t.alive) return;
    updateHPBar(t.hpBar, t.hp / t.maxHp);
    t.atkTimer -= dt;
    if (t.atkTimer > 0) return;

    const enemy = units.find(u => u.alive && u.team !== t.team && Math.hypot(u.mesh.position.x - t.x, u.mesh.position.z - t.z) <= t.range);
    if (enemy) {
      t.atkTimer = t.atkRate;
      spawnProjectile(t.x, 5.5, t.z, enemy, t.dmg, 0xfef08a);
    }
  });

  // Aggiorna Proiettili
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    if (!p.target.alive) {
      scene.remove(p.mesh);
      projectiles.splice(i, 1);
      continue;
    }
    const tx = p.target.x !== undefined ? p.target.x : p.target.mesh.position.x;
    const tz = p.target.z !== undefined ? p.target.z : p.target.mesh.position.z;
    const dx = tx - p.mesh.position.x;
    const dy = 1.5 - p.mesh.position.y;
    const dz = tz - p.mesh.position.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 1.0) {
      damageEntity(p.target, p.dmg);
      scene.remove(p.mesh);
      projectiles.splice(i, 1);
    } else {
      p.mesh.position.x += (dx / d) * p.speed * dt;
      p.mesh.position.y += (dy / d) * p.speed * dt;
      p.mesh.position.z += (dz / d) * p.speed * dt;
    }
  }

  // Aggiorna Effetti
  for (let i = effects.length - 1; i >= 0; i--) {
    const ef = effects[i];
    ef.life -= dt;
    ef.mesh.material.opacity = Math.max(0, ef.life / ef.maxLife);
    if (ef.life <= 0) {
      scene.remove(ef.mesh);
      effects.splice(i, 1);
    }
  }

  renderCardsUI();
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

requestAnimationFrame(animate);
