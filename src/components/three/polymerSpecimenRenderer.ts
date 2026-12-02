import * as THREE from 'three';
import type { PolymerSpec, VerletFractureEvent, VerletTelemetry } from '../../types';
import {
  createTensileGripAssembly,
  createTensileOpticalStage,
  disposeObject3D,
  TensileGripRig,
  TensileOpticalStage,
} from './studioSceneUtils';
import { FractureSparkSystem } from './fractureSparks';

/** Structural duck-typed interface matching VerletPolymerEngine from #22 */
export interface VerletEngineBufferView {
  readonly totalBeads: number;
  readonly totalBonds: number;
  readonly positions: Float32Array;
  readonly bondIndices: Uint16Array;
  readonly bondIntact: Uint8Array;
  readonly bondStress: Float32Array;
  readonly beadIsCrystalline: Uint8Array;
  readonly beadStress: Float32Array;
  consumeFractureEvents(): readonly VerletFractureEvent[];
}

export interface SpecimenRenderOptions {
  maxBeads: number;
  maxBonds: number;
  stageY?: number;
  maxSparks?: number;
}

/**
 * Reusable Nature-Materials-grade 3D polymer tensile specimen renderer:
 * - Precision optical bench with millimeter scale & laser extensometer
 * - Left/right CNC-machined hydraulic tensile grips riding on chrome linear rails
 * - Clearcoat instanced beads + crystalline diamond facets (visibly melt when T >= Tm)
 * - Covalent bond cylinders + selective HDR additive glow overlay on high-tension bonds
 * - Translucent refractive necking specimen glass shell
 * - GPU-instanced orange-crimson fracture spark bursts on real bond scission
 */
export class PolymerSpecimenSceneRig {
  public readonly group: THREE.Group;
  private readonly stage: TensileOpticalStage;
  private readonly leftGrip: TensileGripRig;
  private readonly rightGrip: TensileGripRig;
  private readonly sparks: FractureSparkSystem;

  private readonly beadMesh: THREE.InstancedMesh;
  private readonly crystalFacetMesh: THREE.InstancedMesh;
  private readonly bondMesh: THREE.InstancedMesh;
  private readonly bondGlowMesh: THREE.InstancedMesh;

  private readonly shellMesh: THREE.Mesh;
  private readonly shellGeo: THREE.CylinderGeometry;
  private readonly shellOrigPos: Float32Array;
  private readonly shellMat: THREE.MeshPhysicalMaterial;

  private readonly maxBeads: number;
  private readonly maxBonds: number;

  // Scratch objects (zero per-frame allocations)
  private readonly dummy = new THREE.Object3D();
  private readonly posA = new THREE.Vector3();
  private readonly posB = new THREE.Vector3();
  private readonly mid = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly upVec = new THREE.Vector3(0, 1, 0);
  private readonly quat = new THREE.Quaternion();
  private readonly colorScratch = new THREE.Color();
  private readonly amorphousBase = new THREE.Color();
  private readonly crystalBase = new THREE.Color();
  private readonly warmStressCol = new THREE.Color('#ff7a14');
  private readonly hotCriticalCol = new THREE.Color('#ff1c3c');
  private readonly moltenCol = new THREE.Color('#f97316');
  private readonly glowWarmCol = new THREE.Color('#ff7a18').multiplyScalar(1.65);
  private readonly glowHotCol = new THREE.Color('#ff1e42').multiplyScalar(1.95);
  private readonly crystalSheenCol = new THREE.Color('#3b82f6');

  constructor(opts: SpecimenRenderOptions) {
    this.maxBeads = opts.maxBeads;
    this.maxBonds = opts.maxBonds;
    const stageY = opts.stageY ?? -1.78;

    this.group = new THREE.Group();
    this.group.name = 'PolymerSpecimenRig';

    // 1. Optical lab stage + laser extensometer
    this.stage = createTensileOpticalStage(stageY);
    this.group.add(this.stage.group);

    // 2. CNC hydraulic grips
    this.leftGrip = createTensileGripAssembly('left', stageY);
    this.rightGrip = createTensileGripAssembly('right', stageY);
    this.group.add(this.leftGrip.group, this.rightGrip.group);

    // 3. Fracture spark bursts
    this.sparks = new FractureSparkSystem(opts.maxSparks ?? 220);
    this.group.add(this.sparks.group);

    // 4. Translucent glass specimen shell with smooth dynamic radial necking (subtle rim, zero milky haze)
    this.shellGeo = new THREE.CylinderGeometry(1.06, 1.06, 5.2, 36, 30, true);
    this.shellGeo.rotateZ(Math.PI / 2);
    this.shellOrigPos = new Float32Array(
      (this.shellGeo.attributes.position as THREE.BufferAttribute).array as Float32Array
    );
    this.shellMat = new THREE.MeshPhysicalMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.065,
      roughness: 0.42,
      metalness: 0.04,
      clearcoat: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.shellMesh = new THREE.Mesh(this.shellGeo, this.shellMat);
    this.shellMesh.renderOrder = 2;
    this.group.add(this.shellMesh);

    // 5. Satin-Gloss Sculpted Polymer Monomer Beads (deep rich color, zero whiteout)
    const beadGeo = new THREE.SphereGeometry(0.072, 16, 12);
    const beadMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.34,
      metalness: 0.12,
    });
    this.beadMesh = new THREE.InstancedMesh(beadGeo, beadMat, this.maxBeads);
    this.beadMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.beadMesh.frustumCulled = false;
    this.group.add(this.beadMesh);

    // 6. Crystalline Lamella Faceted Sapphire Accents (distinct deep-cobalt diamonds; melt away at T >= Tm)
    const crystalGeo = new THREE.OctahedronGeometry(0.084, 0);
    const crystalMat = new THREE.MeshStandardMaterial({
      color: '#2563eb',
      roughness: 0.28,
      metalness: 0.42,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.crystalFacetMesh = new THREE.InstancedMesh(crystalGeo, crystalMat, this.maxBeads);
    this.crystalFacetMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.crystalFacetMesh.frustumCulled = false;
    this.group.add(this.crystalFacetMesh);

    // 7. Covalent Bond Cylinders
    const bondGeo = new THREE.CylinderGeometry(0.028, 0.028, 1.0, 10, 1);
    const bondMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.36,
      metalness: 0.15,
    });
    this.bondMesh = new THREE.InstancedMesh(bondGeo, bondMat, this.maxBonds);
    this.bondMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bondMesh.frustumCulled = false;
    this.group.add(this.bondMesh);

    // 8. Selective HDR Bloom Halo ONLY for Critically Stressed Nearly-Snapping Bonds
    const bondGlowGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.0, 8, 1);
    const bondGlowMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      toneMapped: false,
    });
    this.bondGlowMesh = new THREE.InstancedMesh(bondGlowGeo, bondGlowMat, this.maxBonds);
    this.bondGlowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bondGlowMesh.frustumCulled = false;
    this.group.add(this.bondGlowMesh);

    this.hideAllInstances();
  }

  private hideAllInstances(): void {
    this.dummy.position.set(0, -999, 0);
    this.dummy.scale.setScalar(0.0001);
    this.dummy.updateMatrix();
    const white = new THREE.Color('#ffffff');
    for (let i = 0; i < this.maxBeads; i++) {
      this.beadMesh.setMatrixAt(i, this.dummy.matrix);
      this.beadMesh.setColorAt(i, white);
      this.crystalFacetMesh.setMatrixAt(i, this.dummy.matrix);
      this.crystalFacetMesh.setColorAt(i, this.crystalSheenCol);
    }
    for (let i = 0; i < this.maxBonds; i++) {
      this.bondMesh.setMatrixAt(i, this.dummy.matrix);
      this.bondMesh.setColorAt(i, white);
      this.bondGlowMesh.setMatrixAt(i, this.dummy.matrix);
      this.bondGlowMesh.setColorAt(i, this.glowWarmCol);
    }
    this.beadMesh.instanceMatrix.needsUpdate = true;
    this.crystalFacetMesh.instanceMatrix.needsUpdate = true;
    this.bondMesh.instanceMatrix.needsUpdate = true;
    this.bondGlowMesh.instanceMatrix.needsUpdate = true;
  }

  public clearSparks(): void {
    this.sparks.clear();
  }

  public syncFromEngine(
    engine: VerletEngineBufferView,
    telemetry: VerletTelemetry,
    polymer: PolymerSpec,
    showShell: boolean,
    dt: number,
    elapsedSec: number
  ): void {
    // Consume newly broken bond events and ignite incandescent fracture sparks!
    const events = engine.consumeFractureEvents();
    for (let e = 0; e < events.length; e++) {
      this.sparks.spawnBurst(events[e]);
    }
    this.sparks.update(dt);

    // Normalized visual stress ratio for grip LED rings & laser extensometer
    const utsRef = Math.max(8, polymer.roomUtsMPa);
    const stressRatio = Math.min(1, Math.max(0, telemetry.liveStressMPa / utsRef));

    // Position CNC grips smoothly at exact engine boundary grip coordinates
    const leftX = Number.isFinite(telemetry.leftGripX) ? telemetry.leftGripX : -2.6;
    const rightX = Number.isFinite(telemetry.rightGripX) ? telemetry.rightGripX : 2.6;
    const halfSpan = Math.max(1.2, (rightX - leftX) * 0.5);
    const centerX = (leftX + rightX) * 0.5;

    this.leftGrip.group.position.x = leftX - 0.36;
    this.rightGrip.group.position.x = rightX + 0.36;
    this.leftGrip.setStatusColor(stressRatio, telemetry.isFractured);
    this.rightGrip.setStatusColor(stressRatio, telemetry.isFractured);
    this.stage.updateGaugeMarkers(halfSpan, stressRatio, telemetry.isFractured);

    // Update translucent glass specimen shell (necking + split-hide on fracture)
    this.shellMesh.visible = showShell && !telemetry.isFractured;
    if (this.shellMesh.visible) {
      const posAttr = this.shellGeo.attributes.position as THREE.BufferAttribute;
      const neckDrop = Math.max(0, Math.min(0.54, 1 - telemetry.neckRadiusRatio));
      const stretchScale = halfSpan / 2.6;
      for (let i = 0; i < posAttr.count; i++) {
        const ox = this.shellOrigPos[i * 3];
        const oy = this.shellOrigPos[i * 3 + 1];
        const oz = this.shellOrigPos[i * 3 + 2];
        const nx = ox / 2.6; // -1..1
        const neckProfile = 1 - neckDrop * Math.exp(-nx * nx * 3.6);
        posAttr.setXYZ(i, centerX + ox * stretchScale, oy * neckProfile, oz * neckProfile);
      }
      posAttr.needsUpdate = true;
      this.shellGeo.computeVertexNormals();

      // Tint shell gently warm when molten
      if (telemetry.state === 'molten') {
        this.shellMat.color.set('#f97316');
        this.shellMat.opacity = 0.095;
      } else {
        this.shellMat.color.set('#38bdf8');
        this.shellMat.opacity = 0.075;
      }
    }

    // Prepare deeply saturated high-contrast palette (vivid cobalt crystals vs teal/colored amorphous chains)
    this.amorphousBase.set(polymer.chainColorHex);
    this.amorphousBase.multiplyScalar(0.76);
    this.crystalBase.set(polymer.crystalColorHex);
    this.crystalBase.multiplyScalar(0.68);
    const crystalIntact = Math.max(0, Math.min(1, telemetry.crystalIntactRatio));
    const isMolten = telemetry.state === 'molten';

    const positions = engine.positions;
    const beadIsCrystalline = engine.beadIsCrystalline;
    const beadStress = engine.beadStress;
    const beadCount = Math.min(this.maxBeads, engine.totalBeads);

    for (let i = 0; i < beadCount; i++) {
      const px = positions[i * 3];
      const py = positions[i * 3 + 1];
      const pz = positions[i * 3 + 2];
      const isCryst = beadIsCrystalline[i] === 1;
      const bStress = Math.max(0, Math.min(1.5, beadStress[i]));

      // Bead transform
      this.dummy.position.set(px, py, pz);
      this.dummy.rotation.set(0, 0, 0);
      const radiusScale = isCryst && crystalIntact > 0.15 ? 1.12 : 0.94;
      this.dummy.scale.setScalar(radiusScale);
      this.dummy.updateMatrix();
      this.beadMesh.setMatrixAt(i, this.dummy.matrix);

      // Bead color: crystalline sapphire/teal vs amorphous polymer accent -> warm stress -> critical crimson
      if (isCryst) {
        this.colorScratch.copy(this.crystalBase).lerp(this.amorphousBase, 1 - crystalIntact);
      } else {
        this.colorScratch.copy(this.amorphousBase);
      }
      if (isMolten) {
        this.colorScratch.lerp(this.moltenCol, 0.62);
      } else if (bStress > 0.25) {
        const sNorm = Math.min(1, (bStress - 0.25) / 0.8);
        if (sNorm < 0.55) {
          this.colorScratch.lerp(this.warmStressCol, sNorm / 0.55);
        } else {
          this.colorScratch
            .copy(this.warmStressCol)
            .lerp(this.hotCriticalCol, (sNorm - 0.55) / 0.45);
        }
      }
      this.beadMesh.setColorAt(i, this.colorScratch);

      // Crystalline facet diamond shimmer (visibly shrinks & dissolves as T approaches Tm!)
      if (isCryst && crystalIntact > 0.08 && !isMolten) {
        const facetScale = crystalIntact * (0.88 + 0.1 * Math.sin(elapsedSec * 2.2 + i * 0.4));
        this.dummy.position.set(px, py, pz);
        this.dummy.rotation.set(i * 0.3, elapsedSec * 0.4 + i * 0.2, 0);
        this.dummy.scale.setScalar(facetScale);
        this.dummy.updateMatrix();
        this.crystalFacetMesh.setMatrixAt(i, this.dummy.matrix);
        this.colorScratch.copy(this.crystalBase).lerp(this.crystalSheenCol, 0.45);
        this.crystalFacetMesh.setColorAt(i, this.colorScratch);
      } else {
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.crystalFacetMesh.setMatrixAt(i, this.dummy.matrix);
      }
    }

    // Hide any unused bead slots
    for (let i = beadCount; i < this.maxBeads; i++) {
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.beadMesh.setMatrixAt(i, this.dummy.matrix);
      this.crystalFacetMesh.setMatrixAt(i, this.dummy.matrix);
    }

    // Update covalent bonds + selective HDR glow on high-stress bonds
    const bondIndices = engine.bondIndices;
    const bondIntact = engine.bondIntact;
    const bondStress = engine.bondStress;
    const bondCount = Math.min(this.maxBonds, engine.totalBonds);

    for (let b = 0; b < bondCount; b++) {
      if (bondIntact[b] === 0) {
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.bondMesh.setMatrixAt(b, this.dummy.matrix);
        this.bondGlowMesh.setMatrixAt(b, this.dummy.matrix);
        continue;
      }

      const idxA = bondIndices[b * 2];
      const idxB = bondIndices[b * 2 + 1];
      this.posA.set(positions[idxA * 3], positions[idxA * 3 + 1], positions[idxA * 3 + 2]);
      this.posB.set(positions[idxB * 3], positions[idxB * 3 + 1], positions[idxB * 3 + 2]);

      const dist = this.posA.distanceTo(this.posB);
      if (dist < 1e-4 || dist > 3.5) {
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.bondMesh.setMatrixAt(b, this.dummy.matrix);
        this.bondGlowMesh.setMatrixAt(b, this.dummy.matrix);
        continue;
      }

      this.mid.addVectors(this.posA, this.posB).multiplyScalar(0.5);
      this.dir.subVectors(this.posB, this.posA).divideScalar(dist);
      this.quat.setFromUnitVectors(this.upVec, this.dir);

      const s = Math.max(0, Math.min(1.6, bondStress[b]));
      // Slight thinning as bond stretches taut!
      const radialThin = Math.max(0.68, 1.0 - s * 0.22);

      this.dummy.position.copy(this.mid);
      this.dummy.quaternion.copy(this.quat);
      this.dummy.scale.set(radialThin, dist, radialThin);
      this.dummy.updateMatrix();
      this.bondMesh.setMatrixAt(b, this.dummy.matrix);

      const isCrystBond = beadIsCrystalline[idxA] === 1 && beadIsCrystalline[idxB] === 1;
      if (isCrystBond) {
        this.colorScratch.copy(this.crystalBase).lerp(this.amorphousBase, 1 - crystalIntact);
      } else {
        this.colorScratch.copy(this.amorphousBase);
      }

      if (isMolten) {
        this.colorScratch.lerp(this.moltenCol, 0.58);
      } else if (s > 0.22) {
        const sNorm = Math.min(1, (s - 0.22) / 0.78);
        if (sNorm < 0.5) {
          this.colorScratch.lerp(this.warmStressCol, sNorm * 2);
        } else {
          this.colorScratch
            .copy(this.warmStressCol)
            .lerp(this.hotCriticalCol, (sNorm - 0.5) * 2);
        }
      }
      this.bondMesh.setColorAt(b, this.colorScratch);

      // Selective HDR Bloom halo ONLY on taut critical-stress bonds (s > 0.72)
      if (!isMolten && s > 0.72) {
        const gIntensity = Math.min(1, (s - 0.72) / 0.38);
        this.dummy.scale.set(0.85 + gIntensity * 0.42, dist, 0.85 + gIntensity * 0.42);
        this.dummy.updateMatrix();
        this.bondGlowMesh.setMatrixAt(b, this.dummy.matrix);
        this.colorScratch
          .copy(this.glowWarmCol)
          .lerp(this.glowHotCol, gIntensity)
          .multiplyScalar(0.6 + gIntensity * 0.45);
        this.bondGlowMesh.setColorAt(b, this.colorScratch);
      } else {
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0.0001);
        this.dummy.updateMatrix();
        this.bondGlowMesh.setMatrixAt(b, this.dummy.matrix);
      }
    }

    for (let b = bondCount; b < this.maxBonds; b++) {
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.setScalar(0.0001);
      this.dummy.updateMatrix();
      this.bondMesh.setMatrixAt(b, this.dummy.matrix);
      this.bondGlowMesh.setMatrixAt(b, this.dummy.matrix);
    }

    this.beadMesh.instanceMatrix.needsUpdate = true;
    if (this.beadMesh.instanceColor) this.beadMesh.instanceColor.needsUpdate = true;
    this.crystalFacetMesh.instanceMatrix.needsUpdate = true;
    if (this.crystalFacetMesh.instanceColor) this.crystalFacetMesh.instanceColor.needsUpdate = true;
    this.bondMesh.instanceMatrix.needsUpdate = true;
    if (this.bondMesh.instanceColor) this.bondMesh.instanceColor.needsUpdate = true;
    this.bondGlowMesh.instanceMatrix.needsUpdate = true;
    if (this.bondGlowMesh.instanceColor) this.bondGlowMesh.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    this.stage.dispose();
    this.leftGrip.dispose();
    this.rightGrip.dispose();
    this.sparks.dispose();
    disposeObject3D(this.group);
  }
}
