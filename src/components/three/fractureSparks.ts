import * as THREE from 'three';

export interface SparkSpawnEvent {
  x: number;
  y: number;
  z: number;
  energy?: number;
}

interface SparkParticle {
  active: boolean;
  age: number;
  life: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
}

/**
 * Zero-GC Instanced GPU-friendly spark burst & glowing flash pool
 * triggered when covalent polymer bonds snap under critical tension.
 */
export class FractureSparkSystem {
  public readonly group: THREE.Group;
  private readonly maxSparks: number;
  private readonly sparks: SparkParticle[];
  private readonly sparkGeo: THREE.OctahedronGeometry;
  private readonly sparkMat: THREE.MeshBasicMaterial;
  private readonly sparkMesh: THREE.InstancedMesh;

  private readonly flashGeo: THREE.SphereGeometry;
  private readonly flashMat: THREE.MeshBasicMaterial;
  private readonly flashMesh: THREE.InstancedMesh;
  private readonly maxFlashes = 24;
  private readonly flashes: { active: boolean; age: number; life: number; x: number; y: number; z: number; scale: number }[];

  private cursor = 0;
  private flashCursor = 0;
  private readonly dummy = new THREE.Object3D();
  private readonly hotCoreCol = new THREE.Color('#fff1c1').multiplyScalar(2.6);
  private readonly orangeSparkCol = new THREE.Color('#ff6b2b').multiplyScalar(2.2);
  private readonly emberCol = new THREE.Color('#ff2244').multiplyScalar(1.4);
  private readonly colorScratch = new THREE.Color();

  constructor(maxSparks = 220) {
    this.maxSparks = maxSparks;
    this.group = new THREE.Group();
    this.group.name = 'FractureSparkSystem';

    this.sparks = Array.from({ length: maxSparks }, () => ({
      active: false,
      age: 0,
      life: 0.6,
      px: 0,
      py: -999,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      size: 0.04,
    }));

    this.sparkGeo = new THREE.OctahedronGeometry(1, 0);
    this.sparkMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(this.sparkGeo, this.sparkMat, maxSparks);
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkMesh.frustumCulled = false;

    // Initialize hidden off-screen
    this.dummy.position.set(0, -999, 0);
    this.dummy.scale.setScalar(0.0001);
    this.dummy.updateMatrix();
    for (let i = 0; i < maxSparks; i++) {
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
      this.sparkMesh.setColorAt(i, this.hotCoreCol);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    this.group.add(this.sparkMesh);

    // Subtle flash halo orbs at exact scission points
    this.flashes = Array.from({ length: this.maxFlashes }, () => ({
      active: false,
      age: 0,
      life: 0.28,
      x: 0,
      y: -999,
      z: 0,
      scale: 0.16,
    }));
    this.flashGeo = new THREE.SphereGeometry(1, 10, 8);
    this.flashMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ff8c38').multiplyScalar(2.4),
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.flashMesh = new THREE.InstancedMesh(this.flashGeo, this.flashMat, this.maxFlashes);
    this.flashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flashMesh.frustumCulled = false;
    for (let i = 0; i < this.maxFlashes; i++) {
      this.flashMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.flashMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.flashMesh);
  }

  public spawnBurst(ev: SparkSpawnEvent): void {
    const energy = Math.max(0.5, Math.min(2.2, ev.energy ?? 1.0));
    const count = Math.round(6 + energy * 5);

    // Spawn 1 scission flash orb
    const fl = this.flashes[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % this.maxFlashes;
    fl.active = true;
    fl.age = 0;
    fl.life = 0.24 + Math.random() * 0.12;
    fl.x = ev.x;
    fl.y = ev.y;
    fl.z = ev.z;
    fl.scale = 0.12 + energy * 0.09;

    // Spawn radial glowing spark embers
    for (let i = 0; i < count; i++) {
      const s = this.sparks[this.cursor];
      this.cursor = (this.cursor + 1) % this.maxSparks;

      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = (1.1 + Math.random() * 2.6) * energy;

      s.active = true;
      s.age = 0;
      s.life = 0.36 + Math.random() * 0.42;
      s.px = ev.x + (Math.random() - 0.5) * 0.06;
      s.py = ev.y + (Math.random() - 0.5) * 0.06;
      s.pz = ev.z + (Math.random() - 0.5) * 0.06;
      s.vx = Math.sin(phi) * Math.cos(theta) * speed;
      s.vy = Math.sin(phi) * Math.sin(theta) * speed + 0.45;
      s.vz = Math.cos(phi) * speed;
      s.size = 0.024 + Math.random() * 0.032;
    }
  }

  public clear(): void {
    this.dummy.position.set(0, -999, 0);
    this.dummy.scale.setScalar(0.0001);
    this.dummy.updateMatrix();
    for (let i = 0; i < this.maxSparks; i++) {
      this.sparks[i].active = false;
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < this.maxFlashes; i++) {
      this.flashes[i].active = false;
      this.flashMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.flashMesh.instanceMatrix.needsUpdate = true;
  }

  public update(dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    let anySparkDirty = false;
    let anyFlashDirty = false;

    for (let i = 0; i < this.maxSparks; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      anySparkDirty = true;

      s.age += safeDt;
      if (s.age >= s.life) {
        s.active = false;
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      const u = s.age / s.life; // 0 -> 1
      const drag = Math.exp(-3.4 * safeDt);
      s.vx *= drag;
      s.vy = s.vy * drag - 2.6 * safeDt;
      s.vz *= drag;

      s.px += s.vx * safeDt;
      s.py += s.vy * safeDt;
      s.pz += s.vz * safeDt;

      const scale = s.size * (1 - u * u);
      this.dummy.position.set(s.px, s.py, s.pz);
      // Elongate spark slightly along velocity vector for kinetic streak look
      this.dummy.scale.set(scale * 0.75, scale * 1.45, scale * 0.75);
      this.dummy.rotation.set(s.age * 7 + i, s.age * 5, i * 0.7);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);

      if (u < 0.35) {
        this.colorScratch.copy(this.hotCoreCol).lerp(this.orangeSparkCol, u / 0.35);
      } else {
        this.colorScratch.copy(this.orangeSparkCol).lerp(this.emberCol, (u - 0.35) / 0.65);
      }
      this.colorScratch.multiplyScalar(Math.max(0.05, 1 - u * 0.85));
      this.sparkMesh.setColorAt(i, this.colorScratch);
    }

    for (let i = 0; i < this.maxFlashes; i++) {
      const fl = this.flashes[i];
      if (!fl.active) continue;
      anyFlashDirty = true;

      fl.age += safeDt;
      if (fl.age >= fl.life) {
        fl.active = false;
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.flashMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      const u = fl.age / fl.life;
      const pulse = Math.sin(u * Math.PI);
      this.dummy.position.set(fl.x, fl.y, fl.z);
      this.dummy.scale.setScalar(Math.max(0.001, fl.scale * (0.5 + pulse * 0.9) * (1 - u * 0.7)));
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.flashMesh.setMatrixAt(i, this.dummy.matrix);
    }

    if (anySparkDirty) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    }
    if (anyFlashDirty) {
      this.flashMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.sparkMesh.dispose();
    this.flashGeo.dispose();
    this.flashMat.dispose();
    this.flashMesh.dispose();
  }
}
