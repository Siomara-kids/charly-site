/* ============================================================================
 * Charly Unified Skeletal Animation Library v2 (charly_anims.js)
 * Drives ALL THREE 3D Charly models (storybook, toon, realistic) through ONE
 * shared canonical 50-bone skeleton, 15 facial morph targets, and real-time
 * 2-bone analytical canine leg IK (zero paw sliding, flat ground lock!).
 *
 * 34 Actions & Emotes + Rich Multi-Variant Styles across 3 categories:
 *   Locomotion & Postures (6): sit (3 variants), stand (3 variants), walk, trot, run, sneak
 *   Core Game Actions (10):    wave (2 variants), point, think, listen, pencil, cheer,
 *                              jump, oops, sleep (4 variants: sphinx, side_hip, side_sleep, curled), talk
 *   Canine Behaviors (18):     play_bow (2 variants), happy_spin, scratch_ear, shake_off,
 *                              sniff (3 variants), bark (3 variants), stretch (2 variants),
 *                              howl (2 variants), dig (2 variants), roll_over (2 variants),
 *                              head_tilt (2 variants), tail_chase (2 variants),
 *                              nod_yes, shake_no, surprised, love, proud, peekaboo
 *
 * Rotation convention: Character-Space Delta Euler [pitchX, yawY, rollZ] in DEGREES
 *   +X = Charly's Left (screen-right when facing camera at +Z)
 *   +Y = Up
 *   +Z = Forward (toward camera)
 *   -pitchX on a hanging leg -> swings paw FORWARD (+Z)
 *   +pitchX on a hanging leg -> swings paw BACKWARD (-Z)
 *   -pitchX on spine/head    -> pitches UP / tilts head up
 *   +pitchX on spine/head    -> nods DOWN
 *   +yawY                    -> turns toward Charly's LEFT (+X, screen-right)
 *   +rollZ                   -> tilts clockwise toward Charly's LEFT (+X, screen-right)
 *
 * Works both as browser global (`window.CHARLY_ANIMS`) and CommonJS module.
 * ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CHARLY_ANIMS = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => {
    const c = clamp(t, 0, 1);
    return c * c * (3 - 2 * c);
  };
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const bell = (t, a, b) => {
    if (t <= a || t >= b) return 0;
    return Math.sin(((t - a) / (b - a)) * Math.PI);
  };
  const rampHoldRelease = (t, t0, t1, t2, t3) => {
    if (t <= t0 || t >= t3) return 0;
    if (t < t1) return easeOut((t - t0) / Math.max(1e-4, t1 - t0));
    if (t <= t2) return 1;
    return 1 - smooth((t - t2) / Math.max(1e-4, t3 - t2));
  };

  function addRot(pose, bone, rx, ry, rz) {
    const cur = pose.rot[bone];
    if (cur) {
      cur[0] += rx; cur[1] += ry; cur[2] += rz;
    } else {
      pose.rot[bone] = [rx, ry, rz];
    }
  }
  function addPos(pose, bone, dx, dy, dz) {
    const cur = pose.pos[bone];
    if (cur) {
      cur[0] += dx; cur[1] += dy; cur[2] += dz;
    } else {
      pose.pos[bone] = [dx, dy, dz];
    }
  }
  function setMorph(pose, name, val) {
    pose.morph[name] = Math.max(pose.morph[name] || 0, clamp(val, 0, 1));
  }

  function emptyPose() {
    return {
      rot: {},      // boneName -> [rx, ry, rz] degrees (character-space delta)
      pos: {},      // boneName -> [dx, dy, dz] meters (character-space delta)
      morph: {},    // shapeKeyName -> 0..1
      ik: null,     // optional { FL, FR, HL, HR } analytical 2-bone leg IK targets
      yaw: 0,       // whole-character root yaw (deg): 0 = facing front (+Z), +82 = side-walk right (+X)
      pencil: 0,    // 0..1 visibility of detachable pencil prop
      shadowScale: 1,
      pant: 0,      // 0..1 natural happy canine panting intensity
      groundSpeed: 0, // exact meters/sec rearward floor speed matching linear stance velocity!
    };
  }

  /* ------------------------------------------------------------------------
   * 2-Bone Analytical Canine Leg IK Solver (Sagittal Plane + Lateral Trim)
   * Guarantees grounded paws lock cleanly to Y = 0.000 across ALL 3 styles!
   *
   * `geom` is extracted automatically from each model's glTF rest pose:
   *   { FL, FR, HL, HR } where each entry has:
   *   { top: [x,y,z], mid: [x,y,z], low: [x,y,z], paw: [x,y,z], isFront: bool }
   * ---------------------------------------------------------------------- */
  function rotSagX(dy, dz, rad) {
    const c = Math.cos(rad), s = Math.sin(rad);
    return [dy * c - dz * s, dy * s + dz * c];
  }

  function _qEulerXYZ(rxDeg, ryDeg, rzDeg) {
    const hx = rxDeg * DEG * 0.5, hy = ryDeg * DEG * 0.5, hz = rzDeg * DEG * 0.5;
    const sx = Math.sin(hx), cx = Math.cos(hx);
    const sy = Math.sin(hy), cy = Math.cos(hy);
    const sz = Math.sin(hz), cz = Math.cos(hz);
    return [
      sx * cy * cz + cx * sy * sz,
      cx * sy * cz - sx * cy * sz,
      cx * cy * sz + sx * sy * cz,
      cx * cy * cz - sx * sy * sz,
    ];
  }

  function _qMul(a, b) {
    const ax = a[0], ay = a[1], az = a[2], aw = a[3];
    const bx = b[0], by = b[1], bz = b[2], bw = b[3];
    return [
      aw * bx + ax * bw + ay * bz - az * by,
      aw * by - ax * bz + ay * bw + az * bx,
      aw * bz + ax * by - ay * bx + az * bw,
      aw * bw - ax * bx - ay * by - az * bz,
    ];
  }

  function _qConj(q) {
    return [-q[0], -q[1], -q[2], q[3]];
  }

  function _qToEulerXYZ(q) {
    const x = q[0], y = q[1], z = q[2], w = q[3];
    const sinY = clamp(2 * (x * z + w * y), -1, 1);
    const ry = Math.asin(sinY);
    const rx = Math.atan2(-2 * (y * z - w * x), 1 - 2 * (x * x + y * y));
    const rz = Math.atan2(-2 * (x * y - w * z), 1 - 2 * (y * y + z * z));
    return [rx * RAD2DEG, ry * RAD2DEG, rz * RAD2DEG];
  }

  function _v3RotQ(v, q) {
    const x = v[0], y = v[1], z = v[2];
    const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    const ix = qw * x + qy * z - qz * y;
    const iy = qw * y + qz * x - qx * z;
    const iz = qw * z + qx * y - qy * x;
    const iw = -qx * x - qy * y - qz * z;
    return [
      ix * qw + iw * -qx + iy * -qz - iz * -qy,
      iy * qw + iw * -qy + iz * -qx - ix * -qz,
      iz * qw + iw * -qz + ix * -qy - iy * -qx,
    ];
  }

  function getBodyScale(geom) {
    if (!geom || !geom.FL || !geom.HL) return 1.0;
    const fl = Math.hypot(geom.FL.mid[2] - geom.FL.top[2], geom.FL.mid[1] - geom.FL.top[1])
             + Math.hypot(geom.FL.low[2] - geom.FL.mid[2], geom.FL.low[1] - geom.FL.mid[1]);
    const hl = Math.hypot(geom.HL.mid[2] - geom.HL.top[2], geom.HL.mid[1] - geom.HL.top[1])
             + Math.hypot(geom.HL.low[2] - geom.HL.mid[2], geom.HL.low[1] - geom.HL.mid[1]);
    return (fl + hl) / (0.552 + 0.630);
  }

  function solveLegIK(pose, key, target, g, geom) {
    if (!target || !g) return;
    const w = target.weight != null ? clamp(target.weight, 0, 1) : 1;
    if (w <= 1e-4) return;

    const top = g.top, mid = g.mid, low = g.low, paw = g.paw;
    const isFront = g.isFront;
    const side = key[1]; // 'L' or 'R'

    // If a gesture (e.g. wave, point, peekaboo, scratch_ear) explicitly moved this limb, yield cleanly!
    if (target.yieldToGesture) {
      const topName = isFront ? `UpperArm_${side}` : `Thigh_${side}`;
      const rTop = pose.rot[topName];
      if (rTop && (Math.abs(rTop[0]) + Math.abs(rTop[1]) + Math.abs(rTop[2]) > 2.0)) return;
    }

    // Rest segment lengths & rest world sagittal angles (0 = straight down, + = backward -Z)
    const L1 = Math.hypot(mid[2] - top[2], mid[1] - top[1]);
    const L2 = Math.hypot(low[2] - mid[2], low[1] - mid[1]);
    const L3 = Math.hypot(paw[2] - low[2], paw[1] - low[1]);
    if (L1 < 1e-4 || L2 < 1e-4) return;

    const a1_0 = Math.atan2(-(mid[2] - top[2]), -(mid[1] - top[1]));
    const a2_0 = Math.atan2(-(low[2] - mid[2]), -(low[1] - mid[1]));
    const a3_0 = Math.atan2(-(paw[2] - low[2]), -(paw[1] - low[1]));

    // UNIFIED bodyScale across ALL 4 legs so front & hind grounded paws move at the EXACT SAME velocity (ZERO skating!)
    const bodyScale = getBodyScale(geom);
    const rootDY = (pose.pos.Root && pose.pos.Root[1]) || 0;
    const rootDZ = (pose.pos.Root && pose.pos.Root[2]) || 0;

    let topX = top[0], topZ, topY, parentPitchRad = 0, parentYawDeg = 0, parentRollDeg = 0;
    let curQ = [0, 0, 0, 1];
    if (target.useSpineFK && geom && geom.hips) {
      // Exact 3D quaternion forward kinematics through Root -> Hips -> (Spine0 -> Spine1 -> Chest -> Shoulder)
      // Eliminates ALL yaw/roll-induced paw skating to sub-millimeter precision in X, Y, and Z!
      const rOf = (bn) => pose.rot[bn] || [0, 0, 0];
      const step3D = (curP, qCur, fromRest, toRest, bn) => {
        const d = _v3RotQ([toRest[0] - fromRest[0], toRest[1] - fromRest[1], toRest[2] - fromRest[2]], qCur);
        const np = [curP[0] + d[0], curP[1] + d[1], curP[2] + d[2]];
        const r = rOf(bn);
        const nq = (r[0] || r[1] || r[2]) ? _qMul(qCur, _qEulerXYZ(r[0], r[1], r[2])) : qCur;
        return [np, nq];
      };
      const rootDX = (pose.pos.Root && pose.pos.Root[0]) || 0;
      let curP = [geom.hips[0] + rootDX, geom.hips[1] + rootDY, geom.hips[2] + rootDZ];
      const rH = rOf('Hips');
      curQ = (rH[0] || rH[1] || rH[2]) ? _qEulerXYZ(rH[0], rH[1], rH[2]) : [0, 0, 0, 1];
      let sumRx = rH[0], sumRy = rH[1], sumRz = rH[2];
      if (isFront && geom.spine0 && geom.spine1 && geom.chest) {
        [curP, curQ] = step3D(curP, curQ, geom.hips, geom.spine0, 'Spine0');
        [curP, curQ] = step3D(curP, curQ, geom.spine0, geom.spine1, 'Spine1');
        [curP, curQ] = step3D(curP, curQ, geom.spine1, geom.chest, 'Chest');
        const sh = g.shoulder || geom.chest;
        const shName = `Shoulder_${side}`;
        [curP, curQ] = step3D(curP, curQ, geom.chest, sh, shName);
        const dTop = _v3RotQ([top[0] - sh[0], top[1] - sh[1], top[2] - sh[2]], curQ);
        curP = [curP[0] + dTop[0], curP[1] + dTop[1], curP[2] + dTop[2]];
        for (const bn of ['Spine0', 'Spine1', 'Chest', shName]) {
          const r = rOf(bn);
          sumRx += r[0]; sumRy += r[1]; sumRz += r[2];
        }
      } else {
        const dTop = _v3RotQ([top[0] - geom.hips[0], top[1] - geom.hips[1], top[2] - geom.hips[2]], curQ);
        curP = [curP[0] + dTop[0], curP[1] + dTop[1], curP[2] + dTop[2]];
      }
      topX = curP[0];
      topY = curP[1];
      topZ = curP[2];
      parentPitchRad = sumRx * DEG;
      parentYawDeg = sumRy;
      parentRollDeg = sumRz;
    } else {
      topZ = top[2] + rootDZ + (target.socketDZ || 0) * bodyScale;
      topY = top[1] + rootDY + (target.socketDY || 0) * bodyScale;
    }

    // Desired paw position in character space (target.dy = 0 locks paw pads flat on Y = 0.000!)
    const pawZ = paw[2] + (target.dz || 0) * bodyScale;
    const pawY = paw[1] + Math.max(0.0, target.dy || 0) * bodyScale;

    // Step backward up wrist/hock segment (supports absWristAngle = -88 deg for TRUE PLANTIGRADE sit!)
    const a3 = target.absWristAngle != null
      ? target.absWristAngle * DEG
      : a3_0 + (target.wristPitch || 0) * DEG;
    const lowZ = pawZ + L3 * Math.sin(a3);
    const lowY = pawY + L3 * Math.cos(a3);

    // Exact 3D World-X Ground Lock (eliminates lateral X-skating & toe floor-phasing during torso roll like shake_off!)
    const useLock3D = !!(target.useSpineFK && target.lockWorldX && w > 0.99);
    let abductDeg = 0;
    let dz = lowZ - topZ;
    let dy = lowY - topY;
    if (useLock3D) {
      const pawX = paw[0] + (target.dx || 0) * bodyScale;
      const lowX = pawX + (low[0] - paw[0]);
      const tx = lowX - topX;
      const ty = Math.max(0.025, topY - lowY);
      const rx0 = low[0] - top[0];
      // Exact closed-form solution for Rz(abduct) * [rx0, -V] = [tx, -ty] -> 0.000mm drift in X, Y, Z!
      const V = Math.sqrt(Math.max(0.0004, tx * tx + ty * ty - rx0 * rx0));
      abductDeg = (Math.atan2(tx, ty) - Math.atan2(rx0, V)) * RAD2DEG;
      dy = -V;
    }

    const rawD = Math.hypot(dz, dy);
    const maxD = (L1 + L2) * 0.992;
    const minD = Math.abs(L1 - L2) + 0.025;
    const d = clamp(rawD, minD, maxD);

    const phi = Math.atan2(-dz, -dy);
    const cosB1 = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const cosB2 = clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
    const b1 = Math.acos(cosB1);
    const b2 = Math.acos(cosB2);

    let a1, a2;
    if (isFront) {
      a1 = phi + b1;
      a2 = a1 - (Math.PI - b2);
    } else {
      a1 = phi - b1;
      a2 = a1 + (Math.PI - b2);
    }

    const d2 = ((a2 - a2_0) - (a1 - a1_0)) * RAD2DEG;
    const d3 = ((a3 - a3_0) - (a2 - a2_0)) * RAD2DEG;

    if (useLock3D) {
      // Exact non-commutative 3D quaternion cancellation of parent torso roll/pitch/yaw:
      //   - UpperArm/ForeArm tilt in plane Rz(abductDeg) so Wrist/Hock lands on exact [lowX, lowY, lowZ]!
      //   - Wrist/Hock cancels Rz(abductDeg) back to pure sagittal Rx(a3-a3_0) so Paw lands on exact [pawX, pawY, pawZ]!
      //   - Paw/HindPaw sits 100.0% FLAT HORIZONTAL on Y = 0.000 (0.00 deg roll, ZERO skating, ZERO toe floor-phasing!)
      const qLegPlane = _qEulerXYZ(0, target.yaw || 0, abductDeg);
      const qWorldTop = _qMul(qLegPlane, _qEulerXYZ((a1 - a1_0) * RAD2DEG, 0, 0));
      const [rxT, ryT, rzT] = _qToEulerXYZ(_qMul(_qConj(curQ), qWorldTop));
      const qWorldMid = _qMul(qLegPlane, _qEulerXYZ((a2 - a2_0) * RAD2DEG, 0, 0));
      const qWorldLow = _qEulerXYZ((a3 - a3_0) * RAD2DEG, target.yaw || 0, 0);
      const [rxW, ryW, rzW] = _qToEulerXYZ(_qMul(_qConj(qWorldMid), qWorldLow));
      const d4Flat = (target.pawPitch || 0) - (a3 - a3_0) * RAD2DEG;
      if (isFront) {
        addRot(pose, `UpperArm_${side}`, rxT, ryT, rzT);
        addRot(pose, `ForeArm_${side}`, d2, 0, 0);
        addRot(pose, `Wrist_${side}`, rxW, ryW, rzW);
        addRot(pose, `Paw_${side}`, d4Flat, -(target.yaw || 0), 0);
      } else {
        addRot(pose, `Thigh_${side}`, rxT, ryT, rzT);
        addRot(pose, `Shin_${side}`, d2, 0, 0);
        addRot(pose, `Hock_${side}`, rxW, ryW, rzW);
        addRot(pose, `HindPaw_${side}`, d4Flat, -(target.yaw || 0), 0);
      }
      return;
    }

    const d1 = (a1 - a1_0 - parentPitchRad) * RAD2DEG;
    const d4 = (target.pawPitch || 0) - (a3 - a3_0) * RAD2DEG;
    const roll = (target.roll || 0) - (target.useSpineFK ? parentRollDeg : 0);
    const yaw = (target.yaw || 0) - (target.useSpineFK ? parentYawDeg : 0);

    if (isFront) {
      if (target.useSpineFK) {
        addRot(pose, `UpperArm_${side}`, d1 * w, yaw * w, roll * w);
      } else {
        addRot(pose, `Shoulder_${side}`, d1 * 0.24 * w, 0, roll * w);
        addRot(pose, `UpperArm_${side}`, d1 * 0.76 * w, yaw * w, 0);
      }
      addRot(pose, `ForeArm_${side}`, d2 * w, 0, 0);
      addRot(pose, `Wrist_${side}`, d3 * w, 0, 0);
      addRot(pose, `Paw_${side}`, d4 * w, 0, 0);
    } else {
      addRot(pose, `Thigh_${side}`, d1 * w, yaw * w, roll * w);
      addRot(pose, `Shin_${side}`, d2 * w, 0, 0);
      addRot(pose, `Hock_${side}`, d3 * w, 0, 0);
      addRot(pose, `HindPaw_${side}`, d4 * w, 0, 0);
    }
  }

  function applyPoseIK(pose, geom) {
    if (!pose || !geom) return pose;
    if (pose._ikBlend) {
      const { a, b, u, rootLiftY } = pose._ikBlend;
      applyPoseIK(a, geom);
      applyPoseIK(b, geom);
      const res = blendPoses(a, b, u);
      if (rootLiftY) addPos(res, 'Root', 0, rootLiftY, 0);
      res.ik = null;
      for (const k of Object.keys(pose)) delete pose[k];
      Object.assign(pose, res);
      return pose;
    }
    if (!pose.ik) return pose;
    if (pose.groundSpeed) pose.groundSpeed *= getBodyScale(geom);
    for (const k of ['FL', 'FR', 'HL', 'HR']) {
      if (pose.ik[k] && geom[k]) solveLegIK(pose, k, pose.ik[k], geom[k], geom);
    }
    return pose;
  }

  function makeIKBlendPose(a, b, u, rootLiftY = 0) {
    if (u <= 0.0001) return a;
    if (u >= 0.9999) return b;
    const out = blendPoses(a, b, u);
    if (rootLiftY) addPos(out, 'Root', 0, rootLiftY, 0);
    out._ikBlend = { a, b, u, rootLiftY };
    return out;
  }

  /* ------------------------------------------------------------------------
   * Biomechanical Zero-Slip IK Gait Leg Trajectory Generator
   * Modeled directly on Fischer & Lilje ("Dogs in Motion"), Hottinger (1996),
   * and DeCamp (1993/1997) sagittal canine joint kinematics:
   *   - Strictly linear constant velocity during ENTIRE stance phase -> ZERO SKATING!
   *   - Asymmetric early-swing Carpus (Wrist) & Tarsus (Hock) fold peaking at u~0.32,
   *     followed by crisp pre-touchdown extension (double-peak extension curve!)
   *   - Stance carpal compliance yield & explosive late-stance hock push-off!
   *   - Flat paw pad at Y = 0.000 during stance (ZERO floor phasing!)
   * ---------------------------------------------------------------------- */
  function evalScapulaPitch(phase, duty, amp) {
    if (!amp) return 0;
    const p = ((phase % 1) + 1) % 1;
    // Fischer & Lilje ("Dogs in Motion"): scapula protracts forward (-pitchX) at touchdown,
    // sweeps linearly rearward (+pitchX) across stance, then protracts forward during swing!
    if (p < duty) {
      const u = p / duty;
      return lerp(-amp * 0.52, amp * 0.48, u);
    }
    const u = (p - duty) / (1 - duty);
    return lerp(amp * 0.48, -amp * 0.52, smooth(u));
  }

  function evalIKFoot(phase, cfg) {
    const p = ((phase % 1) + 1) % 1;
    const duty = cfg.duty;
    const fwd = cfg.strideFwd;
    const back = cfg.strideBack;

    if (p < duty) {
      // STANCE PHASE: paw planted firmly FLAT on Y = 0.000, strictly linear constant velocity!
      const u = p / duty; // 0 = touchdown (fwd), 1 = push-off (back)
      const dz = lerp(fwd, -back, u);
      const dy = 0.0; // strictly locked to floor!
      // Forelimb carpus: crisp impact compliance yield + roll-over push-off (DeCamp 1993!)
      // Hindlimb hock: landing yield -> powerful late-stance Achilles push-off extension!
      const pushLate = Math.pow(u, 2.2);
      const wristPitch = cfg.isFront
        ? lerp(-7, 13, u) + Math.sin(u * Math.PI) * 3.5
        : lerp(-10, 12, u) + pushLate * (cfg.hockPush || 8);
      const pawPitch = 0.0; // strictly flat pad during stance -> zero toe dip below Y = 0!
      return { dz, dy, wristPitch, pawPitch, roll: cfg.stanceRoll || 0, useSpineFK: true };
    } else if (cfg.isGallop) {
      // TRUE FULL-SPRINT CANINE ROTARY GALLOP SWING ARC (modeled directly on full-stretch sprinting dog photography!):
      //   - Forelimbs: rapid early tuck WAY back under belly -> explosive HORIZONTAL forward reach past nose tip
      //     (dz ~ +0.58m, dy ~ +0.42m, absWristAngle ~ -76°, pawPitch ~ -62° -> straight horizontal arrow!) -> ground strike!
      //   - Hindlimbs: explosive HORIZONTAL rearward kick-out past tail root
      //     (dz ~ -0.66m, dy ~ +0.50m, absWristAngle ~ +78°, pawPitch ~ +68° -> femur/tibia/hock/paw all aligned horizontally!)
      //     -> rapid forward drive WAY under chest/elbows during gathered coil -> ground strike!
      const u = (p - duty) / (1 - duty); // 0 = push-off, 1 = touchdown
      const su = smooth(u);
      const liftShape = Math.sin(Math.pow(u, 0.78) * Math.PI);
      const roll = lerp(cfg.stanceRoll || 0, cfg.swingRoll != null ? cfg.swingRoll : (cfg.stanceRoll || 0), liftShape);

      if (cfg.isFront) {
        // Forelimb 3-stage rotary gallop arc:
        //   1) Clean rear tuck (u ~ 0.00..0.40): sweeps back under ribcage during gathered suspension (elbow >= 65°)!
        //   2) Peak horizontal Superman reach (u ~ 0.32..0.94, peaking u ~ 0.68): straight horizontal arm reaching past nose tip!
        //   3) Downward paw strike (u ~ 0.85..1.00): smoothly aligns sole flat on Y = 0.000!
        const tuckWave  = u < 0.40 ? Math.pow(Math.sin((u / 0.40) * Math.PI), 1.15) : 0.0;
        const reachWave = u > 0.32 ? Math.pow(Math.sin(((u - 0.32) / 0.68) * Math.PI), 0.88) : 0.0;
        const dz = lerp(-back, fwd, su) - tuckWave * 0.046 + reachWave * 0.455;
        const dy = liftShape * 0.044 + tuckWave * 0.012 + reachWave * 0.382;
        // Smooth wrist trajectory: +13° (push-off) -> +42° (clean gathered chest tuck!) -> -78° (straight horizontal reach!) -> -7° (touchdown)
        const baseWrist = lerp(13, -7, su);
        const foldWrist = baseWrist + tuckWave * 26;
        const absWristAngle = lerp(foldWrist, -78.0, reachWave * 0.96);
        // Front paw points forward & slightly cupped downward (+18° world pitch!) at peak stretch — ZERO ski-tip curl!
        const pawPitch = lerp(tuckWave * 34, 18.0, reachWave * 0.96) * liftShape;
        return { dz, dy, absWristAngle, pawPitch, roll, useSpineFK: true };
      } else {
        // Hindlimb 3-stage rotary gallop arc:
        //   1) Peak horizontal rearward blast (u ~ 0.00..0.56, peaking u ~ 0.24): femur+tibia+hock+toes straight horizontal back!
        //   2) Explosive forward gather (u ~ 0.44..0.96, peaking u ~ 0.74): hind paws drive WAY forward under chest/elbows!
        //   3) Crisp touchdown onto Y = 0.000 (u ~ 0.90..1.00)!
        const kickWave   = u < 0.56 ? Math.pow(Math.sin((u / 0.56) * Math.PI), 0.85) : 0.0;
        const gatherWave = u > 0.44 ? Math.pow(Math.sin(((u - 0.44) / 0.56) * Math.PI), 1.00) : 0.0;
        const midFold    = u > 0.40 && u < 0.76 ? Math.sin(((u - 0.40) / 0.36) * Math.PI) : 0.0;
        const dz = lerp(-back, fwd, su) - kickWave * 0.485 + gatherWave * 0.238;
        const dy = liftShape * 0.056 + kickWave * 0.435 + gatherWave * 0.095;
        // Smooth hock trajectory: +26° (push-off) -> +80° (straight horizontal rearward blast!) -> -28° (deep gathered tuck) -> -10° (touchdown)
        const baseHock = lerp(12 + (cfg.hockPush || 14), -10, su) - midFold * 16 - gatherWave * 20;
        const absWristAngle = lerp(baseHock, 80.0, kickWave * 0.97);
        // Hind paw plantarflexes collinear straight backward (+166° world pitch!) with metatarsus — matching real sprinting dog!
        const pawPitch = -gatherWave * 20 + kickWave * 166.0;
        return { dz, dy, absWristAngle, pawPitch, roll, useSpineFK: true };
      }
    } else {
      // SWING PHASE: asymmetric real-dog fold (rapid early fold peaking at u~0.32 -> crisp reach before touchdown!)
      const u = (p - duty) / (1 - duty); // 0 = lift-off, 1 = touchdown
      const su = smooth(u);
      const kickWave  = u < 0.52 ? Math.sin((u / 0.52) * Math.PI) : 0.0;
      const reachWave = u > 0.42 ? Math.sin(((u - 0.42) / 0.58) * Math.PI) : 0.0;
      const dz = lerp(-back, fwd, su)
        - kickWave * (cfg.swingKickBack || 0)
        + reachWave * (cfg.swingReachFwd || 0)
        + Math.sin(u * Math.PI) * (cfg.swingFwdBias || 0);
      const liftShape = Math.sin(Math.pow(u, 0.74) * Math.PI);
      const foldShape = Math.sin(Math.pow(u, 0.56) * Math.PI); // peaks early at u~0.30 like real dog swing flexion!
      // Full-sprint circular limb arc lift: arcing paw UP near chest/hip level when stretching straight forward or kicking straight back!
      const dy = liftShape * cfg.liftH + kickWave * (cfg.kickLiftH || 0) + reachWave * (cfg.reachLiftH || 0);
      const extReach = cfg.isFront ? reachWave * (cfg.extendReachDeg || 0) : kickWave * (cfg.extendKickDeg || 0);
      const preStrikeExt = u > 0.72 ? Math.sin(((u - 0.72) / 0.28) * Math.PI) * (cfg.isFront ? 9 : 6) : 0;
      const wristPitch = cfg.isFront
        ? lerp(13, -7, su) + foldShape * (cfg.wristFold || 52) - extReach - preStrikeExt
        : lerp(12 + (cfg.hockPush || 8), -10, su) - foldShape * (cfg.hockFold || 30) + extReach;
      const pawPitch = foldShape * (cfg.isFront ? 28 : 18) - extReach * 0.55;
      const roll = lerp(cfg.stanceRoll || 0, cfg.swingRoll != null ? cfg.swingRoll : (cfg.stanceRoll || 0), liftShape);
      return { dz, dy, wristPitch, pawPitch, roll, useSpineFK: true };
    }
  }

  /* ------------------------------------------------------------------------
   * Base Standing Posture:
   *   - Ribcage breathes gently while Shoulder_L/R counter-rotate & ALL 4 legs
   *     use exact spine-FK IK -> front & hind legs stay 100% STATIONARY on floor!
   * ---------------------------------------------------------------------- */
  function applyStandBase(pose, weight, t) {
    if (weight <= 1e-4) return;
    const w = weight;
    const breath = Math.sin(t * 2.1);

    // Gentle living ribcage breathing — ZERO Root bob, counter-pitched Shoulder_L/R so front legs
    // are completely DECOUPLED from the breathing ribcage!
    addRot(pose, 'Spine1', (breath * 0.35) * w, 0, 0);
    addRot(pose, 'Chest', (-breath * 1.05) * w, 0, 0);
    addRot(pose, 'Shoulder_L', (breath * 0.70) * w, 0, 0);
    addRot(pose, 'Shoulder_R', (breath * 0.70) * w, 0, 0);
    addRot(pose, 'Neck0', (breath * 0.55) * w, 0, 0);
    addRot(pose, 'Head', (breath * 0.15) * w, 0, 0);

    // Exact spine-FK ground-locked IK on ALL 4 feet -> 0.000mm drift during breathing!
    pose.ik = pose.ik || {};
    for (const k of ['FL', 'FR', 'HL', 'HR']) {
      pose.ik[k] = { dz: 0, dy: 0, wristPitch: 0, pawPitch: 0, weight: w, useSpineFK: true };
    }

    // Subtle living tail plume sway around exact rest pose
    const tw = Math.sin(t * 2.2) * 3.5;
    for (let i = 0; i < 5; i++) {
      addRot(pose, `Tail${i}`, 0, (tw * (0.4 + i * 0.14)) * w, 0);
    }

    addRot(pose, 'Ear_L0', 0, 0, (breath * 0.8) * w);
    addRot(pose, 'Ear_R0', 0, 0, (-breath * 0.8) * w);
  }

  /* ------------------------------------------------------------------------
   * Base Sitting Posture (Anatomically true PLANTIGRADE dog sit:
   *   - Pelvis lowered squarely onto the floor behind the folded hind limbs
   *   - ENTIRE hind foot (calcaneus heel + horizontal metatarsals + toes)
   *     resting FLAT on Y = 0.000 via exact spine-FK plantigrade IK!
   *   - Front paws planted flat & level on Y = 0.000 via exact spine-FK IK!
   *   - Tail resting gracefully ON TOP of the floor behind the hips!)
   * ---------------------------------------------------------------------- */
  function applySitBase(pose, weight, t) {
    if (weight <= 1e-4) return;
    const w = weight;
    const breath = Math.sin(t * 2.15);

    // Authentic grounded canine sit:
    //   - Pelvis tilts cleanly backward (-46 deg) so sitting butt/ischium rests squarely on Y = 0.000
    //     while the hip socket stays naturally elevated (~35 cm) so the stifle (back knee) stays OPEN
    //     and NEVER folds the shin/hock through itself!
    //   - ENTIRE hind foot (calcaneus heel + horizontal metatarsals + toes) rests FLAT on Y = 0.000
    //     forward of the rump via exact 3D spine-FK plantigrade IK!
    //   - Front paws lock cleanly flat on Y = 0.000 via exact 3D spine-FK IK!
    addPos(pose, 'Root', 0, -0.512 * w, 0);
    addRot(pose, 'Hips', -41 * w, 0, 0);
    addRot(pose, 'Spine0', -2 * w, 0, 0);
    addRot(pose, 'Spine1', -2 * w, 0, 0);
    addRot(pose, 'Chest', (16 - breath * 1.1) * w, 0, 0);
    addRot(pose, 'Neck0', (17 + breath * 0.7) * w, 0, 0);
    addRot(pose, 'Neck1', 8 * w, 0, 0);
    addRot(pose, 'Head', (4 + breath * 0.4) * w, 0, 0);
    addRot(pose, 'BandanaKnot', 16 * w, 0, 0);

    // Decoupled scapular counter-pitch (+breath*1.1) so ribcage breathing NEVER moves front legs in sit!
    addRot(pose, 'Shoulder_L', (-4 + breath * 1.1) * w, 0, 0);
    addRot(pose, 'Shoulder_R', (-4 + breath * 1.1) * w, 0, 0);

    // Exact spine-FK ground-locked IK for BOTH front paws AND full flat plantigrade hind feet!
    pose.ik = pose.ik || {};
    pose.ik.FL = { dz: 0.045, dy: 0.0, wristPitch: 0, pawPitch: 0, roll: -1.5, weight: w, useSpineFK: true, yieldToGesture: true };
    pose.ik.FR = { dz: 0.045, dy: 0.0, wristPitch: 0, pawPitch: 0, roll:  1.5, weight: w, useSpineFK: true, yieldToGesture: true };
    // TRUE CANINE SIT GEOMETRY: Upright straight front legs, grounded pelvis, open natural stifle (back knee)
    // with ZERO shin-through-foot folding, and entire hind foot (heel + metatarsals + toes) flat on Y = 0.000!
    pose.ik.HL = { dz: 0.44, dy: 0.008, absWristAngle: -88.0, pawPitch: 0, yaw:  13, roll:  7, weight: w, useSpineFK: true, yieldToGesture: true };
    pose.ik.HR = { dz: 0.44, dy: 0.008, absWristAngle: -88.0, pawPitch: 0, yaw: -13, roll: -7, weight: w, useSpineFK: true, yieldToGesture: true };

    // Tail sweeps gracefully out & up along the floor behind the grounded butt (never clips below Y = 0!)
    const wag = Math.sin(t * 2.5) * 5.0;
    addRot(pose, 'Tail0', 70 * w, (22 + wag) * w, 0);
    addRot(pose, 'Tail1', 26 * w, (16 + wag * 0.85) * w, 0);
    addRot(pose, 'Tail2', 14 * w, (10 + wag * 0.65) * w, 0);
    addRot(pose, 'Tail3',  8 * w, ( 6 + wag * 0.45) * w, 0);

    // Calm closed friendly smile at rest (overhanging upper lip flaps stay softly draped — zero micro-gap!)
    setMorph(pose, 'mouth_smile', 0.25 * w);

    const glance = bell(t % 5.6, 2.5, 4.1);
    addRot(pose, 'Head', 0, glance * 7 * w, glance * 3.0 * w);
    addRot(pose, 'Eye_L', 0, glance * 10 * w, 0);
    addRot(pose, 'Eye_R', 0, glance * 10 * w, 0);
    addRot(pose, 'Ear_L0', 0, 0, (4 + breath * 1.2) * w);
    addRot(pose, 'Ear_R0', 0, 0, (-4 - breath * 1.2) * w);
  }

  /* ------------------------------------------------------------------------
   * Unified Biomechanical Canine Gait Engine (Walk / Trot / Rotary Gallop / Sneak)
   * Uses real-time 2-bone analytical leg IK so paws lock cleanly to Y = 0!
   * Note: +pitchX on Tail0..4 LIFTS tail UP behind the rump (zero leg clipping!).
   * ---------------------------------------------------------------------- */
  function applyCanineGait(pose, weight, cyclePhase, facingYaw, mode) {
    if (weight <= 1e-4) return;
    const w = weight;
    const p = cyclePhase;

    const profiles = {
      walk: {
        // Organic 2-at-a-time diagonal large-dog walk: (HL+FR) & (HR+FL) paired with subtle 4% hind-leads-fore offset!
        // Fischer & Lilje / Hottinger 1996 exact ROMs: Scapula ~12.2°, Shoulder ~21°, Elbow ~55°, Carpus ~71°, Hip ~41°, Stifle ~42°, Hock ~51°!
        phases: { HL: 0.00, FR: 0.04, HR: 0.50, FL: 0.54 },
        strideDur: 0.78, dutyF: 0.64, dutyH: 0.64,
        scapulaAmp: 12.2, hockPush: 5,
        strideFwdFL: 0.140, strideBackFL: 0.134, strideFwdFR: 0.140, strideBackFR: 0.134, liftHF: 0.132, wristFold: 54,
        strideFwdHL: 0.140, strideBackHL: 0.134, strideFwdHR: 0.140, strideBackHR: 0.134, liftHH: 0.068, hockFold: 22,
        swingKickBackF: 0.028, swingReachFwdF: 0.095,
        bobAmp: 0.011, bobFreq: 2, baseDrop: -0.014,
        spinePitch: 1.2, spineFlex: 2.2, swayYaw: 1.8, rollAmp: 1.2,
        headNod: 2.2, headPitch: -11.5, neckPitch: 10.5, neck1Pitch: 5.0,
        tailLift: 9, tailWag: 9, earBounce: 5.5, pant: 0.0, smile: 0.22,
      },
      trot: {
        // Signature FCI 201 effortless, springy Maremma 2-beat diagonal trot with crisp ~8-12% airborne suspension!
        // DeCamp 1993 / Dogs in Motion exact ROMs: Scapula ~19°, Shoulder ~26°, Elbow ~58°, Carpus ~88°, Hip ~40°, Stifle ~45°, Hock ~49°!
        phases: { HL: 0.00, FR: 0.01, HR: 0.50, FL: 0.51 },
        strideDur: 0.54, dutyF: 0.44, dutyH: 0.44,
        scapulaAmp: 18.0, hockPush: 10,
        strideFwdFL: 0.184, strideBackFL: 0.172, strideFwdFR: 0.184, strideBackFR: 0.172, liftHF: 0.146, wristFold: 64,
        strideFwdHL: 0.184, strideBackHL: 0.172, strideFwdHR: 0.184, strideBackHR: 0.172, liftHH: 0.140, hockFold: 16,
        swingReachFwdF: 0.074,
        bobAmp: 0.017, bobFreq: 2, baseDrop: -0.028,
        spinePitch: 1.3, spineFlex: 2.0, swayYaw: 1.4, rollAmp: 0.9,
        headNod: 2.0, headPitch: -18.5, neckPitch: 16.5, neck1Pitch: 6.5,
        tailLift: 8, tailWag: 8, earBounce: 9.5, pant: 0.48, smile: 0.45,
      },
      run: {
        // TRUE FULL-SPRINT CANINE DOUBLE-SUSPENSION ROTARY GALLOP (1:1 real sprinting dog full horizontal stretch & coil!):
        //   - Extended Suspension (p~0.33): ENTIRE forelegs stretched horizontally forward past nose tip (+0.60m, dy=+0.45m, wrist -78°),
        //     ENTIRE hindlegs blasted horizontally backward past tail (-0.67m, dy=+0.52m, hock +80°), spine flat/extended,
        //     neck & head stretched straight forward horizontally, tail streaming straight back above hocks, soaring airborne!
        //   - Gathered Coil (p~0.83): deep ~39° lumbar C-arch with hind paws driving forward under elbows & forelegs tucked under ribcage!
        isGallop: true,
        phases: { HL: 0.00, HR: 0.09, FR: 0.47, FL: 0.56 },
        strideDur: 0.44, dutyF: 0.22, dutyH: 0.22,
        scapulaAmp: 40, hockPush: 16,
        strideFwdFL: 0.200, strideBackFL: 0.210, strideFwdFR: 0.205, strideBackFR: 0.205, liftHF: 0.070, wristFold: 62,
        strideFwdHL: 0.200, strideBackHL: 0.210, strideFwdHR: 0.210, strideBackHR: 0.200, liftHH: 0.060, hockFold: 24,
        bobAmp: 0.049, bobFreq: 2, bobPhaseOff: -0.36, baseDrop: -0.072,
        spinePitch: 5.5, spineFlex: 35.2, swayYaw: 1.2, rollAmp: 1.1,
        headNod: 2.0, headPitch: -34.0, neckPitch: 34.0, neck1Pitch: 11.0,
        tailLift: 18, tailWag: 3, earBounce: 14, pant: 0.92, smile: 0.55,
      },
      sneak: {
        // Low stealthy predatory Border-Collie stalk: deep athletic crouch, low outstretched horizontal neck & head BELOW withers!
        phases: { HL: 0.00, FL: 0.25, HR: 0.50, FR: 0.75 },
        strideDur: 1.05, dutyF: 0.74, dutyH: 0.74,
        scapulaAmp: 11.8, hockPush: 4,
        strideFwdFL: 0.114, strideBackFL: 0.110, strideFwdFR: 0.114, strideBackFR: 0.110, liftHF: 0.064, wristFold: 44,
        strideFwdHL: 0.114, strideBackHL: 0.110, strideFwdHR: 0.114, strideBackHR: 0.110, liftHH: 0.132, hockFold: 14,
        bobAmp: 0.004, bobFreq: 2, baseDrop: -0.132,
        spinePitch: 1.2, spineFlex: 2.0, swayYaw: 2.4, rollAmp: 1.4,
        headNod: 0.8, headPitch: -48, neckPitch: 44,
        tailLift: -22, tailWag: 2, earBounce: 2, pant: 0.0, smile: 0.0,
      },
    };
    const pr = profiles[mode] || profiles.walk;

    // Exact physical rearward floor speed (m/s) matching the linear stance phase of ALL 4 grounded paws!
    const strideSpan = pr.strideFwdFL + pr.strideBackFL;
    pose.groundSpeed = Math.max(pose.groundSpeed || 0, (strideSpan / (pr.dutyF * pr.strideDur)) * w);

    const bob = Math.sin((p + (pr.bobPhaseOff || 0)) * TAU * pr.bobFreq - 0.35) * pr.bobAmp;
    const rootY = pr.baseDrop + bob;
    const pitchWave = Math.cos(p * TAU * pr.bobFreq) * pr.spinePitch;
    // In rotary gallop: positive flexWave arches lumbar spine during gathered phase (p~0.85), negative extends at p~0.35!
    const flexWave = Math.sin((p - 0.57) * TAU) * pr.spineFlex;
    const swayYaw = Math.sin(p * TAU) * pr.swayYaw;
    const roll = Math.sin(p * TAU) * pr.rollAmp;

    pose.yaw = lerp(pose.yaw, facingYaw, w);
    addPos(pose, 'Root', 0, rootY * w, 0);
    pose.shadowScale = lerp(pose.shadowScale, clamp(1 - Math.max(0, rootY) * 2.0, 0.72, 1.06), w);

    // Natural canine spine articulation (true C-arch convex gathered coil -> sleek flat extended stretch!)
    // Balanced around mid-spine so Chest stays at reachable height at forelimb touchdown (zero stanceYErr!)
    addRot(pose, 'Hips', (pitchWave - flexWave * 0.55) * w, swayYaw * w, roll * w);
    addRot(pose, 'Spine0', (flexWave * 0.62) * w, -swayYaw * 0.65 * w, -roll * 0.5 * w);
    addRot(pose, 'Spine1', (flexWave * 0.58) * w, -swayYaw * 0.65 * w, -roll * 0.4 * w);
    addRot(pose, 'Chest', (-pitchWave * 0.80 - flexWave * 0.55) * w, -swayYaw * 0.5 * w, -roll * 0.5 * w);

    // Fischer & Lilje ("Dogs in Motion"): real scapular protraction/retraction sliding across thorax!
    // Applied BEFORE solveLegIK (which uses exact 3D spine-FK through Shoulder_L/R -> 0.00mm paw slip!)
    if (pr.scapulaAmp) {
      addRot(pose, 'Shoulder_L', evalScapulaPitch(p + pr.phases.FL, pr.dutyF, pr.scapulaAmp) * w, 0, 0);
      addRot(pose, 'Shoulder_R', evalScapulaPitch(p + pr.phases.FR, pr.dutyF, pr.scapulaAmp) * w, 0, 0);
    }

    // Steady canine head stabilization on the horizon (smooth natural flow from chest -> neck -> head!)
    const headNod = Math.sin(p * TAU * pr.bobFreq - 0.70) * pr.headNod;
    const gallopStretch = mode === 'run' ? Math.max(0, -Math.sin((p - 0.57) * TAU)) : 0;
    if (mode === 'run') addRot(pose, 'Chest', (4.5 + gallopStretch * 4.5) * w, 0, 0);
    addRot(pose, 'Neck0', (pr.neckPitch + gallopStretch * 8.0 + headNod * 0.55) * w, 0, 0);
    if (pr.neck1Pitch) addRot(pose, 'Neck1', (pr.neck1Pitch + gallopStretch * 4.0) * w, 0, 0);
    addRot(pose, 'Head', (pr.headPitch - gallopStretch * 11.0 - pitchWave * 0.35 + headNod) * w, 0, 0);
    if (mode === 'sneak') {
      addRot(pose, 'Spine1', 3.0 * w, 0, 0);
      addRot(pose, 'Chest', 6.0 * w, 0, 0);
      addRot(pose, 'Neck1', 18.0 * w, 0, 0);
      addRot(pose, 'Brow_L', 0, 0, -14 * w);
      addRot(pose, 'Brow_R', 0, 0, 14 * w);
      setMorph(pose, 'sleepy_eyes', 0.35 * w);
    } else {
      setMorph(pose, 'mouth_smile', pr.smile * w);
      pose.pant = Math.max(pose.pant, pr.pant * w);
    }

    // 2-Bone Analytical Leg IK Targets for all 4 legs (exact spine-FK + dramatic canine stretch/coil + clearance!)
    pose.ik = pose.ik || {};
    const swingAbduct = mode === 'run' ? 8.5 : (mode === 'trot' ? 2.5 : 1.0);
    const fl = evalIKFoot(p + pr.phases.FL, {
      isFront: true, isGallop: !!pr.isGallop, duty: pr.dutyF,
      strideFwd: pr.strideFwdFL, strideBack: pr.strideBackFL, liftH: pr.liftHF, wristFold: pr.wristFold,
      swingKickBack: pr.swingKickBackF || 0, kickLiftH: pr.kickLiftHF || 0,
      swingReachFwd: pr.swingReachFwdF || 0, reachLiftH: pr.reachLiftHF || 0, extendReachDeg: pr.extendReachDeg || 0,
      stanceRoll: 0.0, swingRoll: -2.2,
    });
    const fr = evalIKFoot(p + pr.phases.FR, {
      isFront: true, isGallop: !!pr.isGallop, duty: pr.dutyF,
      strideFwd: pr.strideFwdFR, strideBack: pr.strideBackFR, liftH: pr.liftHF, wristFold: pr.wristFold,
      swingKickBack: pr.swingKickBackF || 0, kickLiftH: pr.kickLiftHF || 0,
      swingReachFwd: pr.swingReachFwdF || 0, reachLiftH: pr.reachLiftHF || 0, extendReachDeg: pr.extendReachDeg || 0,
      stanceRoll: 0.0, swingRoll: 2.2,
    });
    const hl = evalIKFoot(p + pr.phases.HL, {
      isFront: false, isGallop: !!pr.isGallop, duty: pr.dutyH, hockPush: pr.hockPush || 8,
      strideFwd: pr.strideFwdHL, strideBack: pr.strideBackHL, liftH: pr.liftHH, hockFold: pr.hockFold,
      swingKickBack: pr.swingKickBackH || 0, kickLiftH: pr.kickLiftHH || 0,
      swingReachFwd: pr.swingReachFwdH || 0, reachLiftH: pr.reachLiftHH || 0, extendKickDeg: pr.extendKickDeg || 0,
      stanceRoll: 0.5, swingRoll: swingAbduct,
    });
    const hr = evalIKFoot(p + pr.phases.HR, {
      isFront: false, isGallop: !!pr.isGallop, duty: pr.dutyH, hockPush: pr.hockPush || 8,
      strideFwd: pr.strideFwdHR, strideBack: pr.strideBackHR, liftH: pr.liftHH, hockFold: pr.hockFold,
      swingKickBack: pr.swingKickBackH || 0, kickLiftH: pr.kickLiftHH || 0,
      swingReachFwd: pr.swingReachFwdH || 0, reachLiftH: pr.reachLiftHH || 0, extendKickDeg: pr.extendKickDeg || 0,
      stanceRoll: -0.5, swingRoll: -swingAbduct,
    });
    fl.weight = fr.weight = hl.weight = hr.weight = w;
    pose.ik.FL = fl; pose.ik.FR = fr; pose.ik.HL = hl; pose.ik.HR = hr;

    // Flowing plumed tail traveling wave BEHIND the rump (+pitchX = UP!)
    // In rotary gallop, tail streams STRAIGHT BACK HORIZONTALLY cleanly above the outstretched hind legs (slight tip lift)!
    if (mode === 'run') {
      const tailRudder = Math.sin((p - 0.58) * TAU) * 14;
      const tailStraight = [42, 12, 8, 12, 16];
      for (let i = 0; i < 5; i++) {
        const wave = Math.sin(p * TAU - i * 0.65) * (pr.tailWag * (0.55 + i * 0.18));
        addRot(pose, `Tail${i}`, (tailStraight[i] + tailRudder * (0.30 + i * 0.10)) * w, wave * w, 0);
      }
    } else {
      for (let i = 0; i < 5; i++) {
        const wave = Math.sin(p * TAU - i * 0.65) * (pr.tailWag * (0.55 + i * 0.18));
        const vert = Math.sin(p * TAU * pr.bobFreq - i * 0.50) * 3.0;
        addRot(pose, `Tail${i}`, (pr.tailLift * (0.65 + i * 0.10) + vert) * w, wave * w, 0);
      }
    }

    // Floppy ears & upper mouth flaps (flews) bounce strictly OUTSIDE the head (ZERO inward skull phasing!)
    // Outward-rectified cascading floppy wave across Ear_0 -> Ear_1 -> Ear_2 (matching real sprinting dog & skeleton!)
    const earOut0 = 0.5 + 0.5 * Math.sin(p * TAU * pr.bobFreq - 0.85);
    const earOut1 = 0.5 + 0.5 * Math.sin(p * TAU * pr.bobFreq - 1.25);
    const earOut2 = 0.5 + 0.5 * Math.sin(p * TAU * pr.bobFreq - 1.65);
    const streamBack = mode === 'run' ? 20 : (mode === 'trot' ? 7 : 0);
    const baseOut = mode === 'run' ? 11 : (mode === 'trot' ? 4.5 : 1.5);
    addRot(pose, 'Ear_L0', streamBack * w, 0, (baseOut + earOut0 * pr.earBounce * 1.10) * w);
    addRot(pose, 'Ear_L1', streamBack * 0.45 * w, 0, (baseOut * 0.40 + earOut1 * pr.earBounce * 0.90) * w);
    addRot(pose, 'Ear_L2', streamBack * 0.25 * w, 0, (earOut2 * pr.earBounce * 0.80) * w);
    addRot(pose, 'Ear_R0', streamBack * w, 0, -(baseOut + earOut0 * pr.earBounce * 1.10) * w);
    addRot(pose, 'Ear_R1', streamBack * 0.45 * w, 0, -(baseOut * 0.40 + earOut1 * pr.earBounce * 0.90) * w);
    addRot(pose, 'Ear_R2', streamBack * 0.25 * w, 0, -(earOut2 * pr.earBounce * 0.80) * w);
    if (mode === 'run' || mode === 'trot') {
      const fAmp = mode === 'run' ? 14 : 5;
      const fWave = Math.sin(p * TAU * pr.bobFreq - 0.55) * fAmp;
      addRot(pose, 'Flew_L', (-fAmp * 0.45 - Math.max(0, fWave) * 0.3) * w, 0, (fAmp * 0.5 + fWave) * w);
      addRot(pose, 'Flew_R', (-fAmp * 0.45 - Math.max(0, fWave) * 0.3) * w, 0, (-fAmp * 0.5 - fWave) * w);
    }

    // Bandana tail flutter during energetic locomotion
    const flutter = Math.sin(p * TAU * pr.bobFreq - 0.5) * (mode === 'run' ? 16 : mode === 'trot' ? 10 : 4);
    addRot(pose, 'BandanaTail_L', (streamBack * 0.7 + flutter) * w, 0, flutter * 0.35 * w);
    addRot(pose, 'BandanaTail_R', (streamBack * 0.7 - flutter * 0.8) * w, 0, -flutter * 0.35 * w);
  }

  /* Resolve an action's variant id cleanly (supports string id, numeric index, or default 0) */
  function resolveVariant(def, v) {
    if (!def || !def.variants || !def.variants.length) return null;
    if (typeof v === 'number' && def.variants[v]) return def.variants[v].id;
    if (typeof v === 'string') {
      const hit = def.variants.find((x) => x.id === v);
      if (hit) return hit.id;
    }
    return def.variants[0].id;
  }

  /* ------------------------------------------------------------------------
   * Complete 34-Action & Multi-Variant Emote Catalog
   * ---------------------------------------------------------------------- */
  const ACTIONS = {
    // ================= LOCOMOTION & POSTURES (6) =================
    sit: {
      category: 'locomotion', label: 'Sit', duration: 5.6, loop: true,
      variants: [
        { id: 'square', label: 'Square Sit' },
        { id: 'sloppy', label: 'Lazy Hip Sit' },
        { id: 'watchful', label: 'Alert Watch' },
      ],
      evaluate(t, opts = {}) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const v = resolveVariant(ACTIONS.sit, opts.variant);
        if (v === 'sloppy') {
          // Relaxed "puppy sit / lazy hip sit": rolls casually onto right hip while front stays upright & friendly!
          const breath = Math.sin(t * 2.15);
          addPos(pose, 'Root', 0, -0.014, 0);
          addRot(pose, 'Hips', 3, 4, 16);
          addRot(pose, 'Spine0', -1, -2, -7);
          addRot(pose, 'Spine1', -1, -2, -5);
          addRot(pose, 'Chest', 2, 0, -4);
          addRot(pose, 'Neck0', 2, 3, -3);
          addRot(pose, 'Head', 0, 5, -6 + breath * 1.2);
          // Front paws stay solidly grounded flat; left hind leg splays casually slightly wider out to the side!
          pose.ik.FL = { dx: 0.015, dz: 0.045, dy: 0.0, wristPitch: 0, pawPitch: 0, weight: 1.0, useSpineFK: true, lockWorldX: true };
          pose.ik.FR = { dx: -0.015, dz: 0.045, dy: 0.0, wristPitch: 0, pawPitch: 0, weight: 1.0, useSpineFK: true, lockWorldX: true };
          pose.ik.HL = { dx: 0.075, dz: 0.42, dy: 0.014, absWristAngle: -88.0, pawPitch: 0, yaw: 24, roll: 14, weight: 1.0, useSpineFK: true, lockWorldX: true };
          pose.ik.HR = { dx: -0.015, dz: 0.44, dy: 0.014, absWristAngle: -88.0, pawPitch: 0, yaw: -10, roll: -5, weight: 1.0, useSpineFK: true, lockWorldX: true };
          addRot(pose, 'Tail0', 10, 14, 0);
          addRot(pose, 'Tail1', 4, 10, 0);
          setMorph(pose, 'mouth_smile', 0.45);
          setMorph(pose, 'happy_eyes', 0.30);
        } else if (v === 'watchful') {
          // Noble flock-guardian sit: proud chest, perked ears, slow alert left-right horizon scan!
          const scan = Math.sin(t * 1.12);
          const scanSlow = Math.sin(t * 0.56);
          addRot(pose, 'Chest', -5, scan * 5, 0);
          addRot(pose, 'Neck0', -5, scan * 8, 0);
          addRot(pose, 'Head', -4, scan * 18, -scan * 4);
          addRot(pose, 'Eye_L', 0, scan * 14, 0);
          addRot(pose, 'Eye_R', 0, scan * 14, 0);
          addRot(pose, 'Ear_L0', -8, 8, 15 + Math.max(0, scanSlow) * 6);
          addRot(pose, 'Ear_R0', -8, -8, -15 - Math.max(0, -scanSlow) * 6);
          addPos(pose, 'Brow_L', 0, 0.008, 0);
          addPos(pose, 'Brow_R', 0, 0.008, 0);
          addRot(pose, 'Tail0', 8, scan * 6, 0);
        }
        return pose;
      },
    },

    stand: {
      category: 'locomotion', label: 'Stand', duration: 4.5, loop: true,
      variants: [
        { id: 'calm', label: 'Calm Stand' },
        { id: 'alert', label: 'Alert Watch' },
        { id: 'relaxed', label: 'Relaxed Idle' },
      ],
      evaluate(t, opts = {}) {
        const pose = emptyPose();
        applyStandBase(pose, 1.0, t);
        const v = resolveVariant(ACTIONS.stand, opts.variant);
        if (v === 'alert') {
          // Attentive guardian watch: slight forward poise, ears perked, tail flagged higher, scanning left/right!
          const scan = Math.sin(t * 1.35);
          addRot(pose, 'Chest', -4, scan * 4, 0);
          addRot(pose, 'Neck0', -7, scan * 7, 0);
          addRot(pose, 'Head', -5, scan * 16, -scan * 3);
          addRot(pose, 'Eye_L', 0, scan * 12, 0);
          addRot(pose, 'Eye_R', 0, scan * 12, 0);
          addRot(pose, 'Ear_L0', -10, 10, 18);
          addRot(pose, 'Ear_R0', -10, -10, -18);
          addRot(pose, 'Tail0', 24, scan * 6, 0);
          addRot(pose, 'Tail1', 12, scan * 5, 0);
          addRot(pose, 'Tail2', 6, scan * 4, 0);
        } else if (v === 'relaxed') {
          // Soft living idle: gentle head curiosity tilt, friendly tail wag & warm smile
          const sway = Math.sin(t * 1.4);
          const wag = Math.sin(t * 5.4) * 11;
          addRot(pose, 'Neck0', 4, sway * 5, sway * 2);
          addRot(pose, 'Head', 2, sway * 10, sway * 7);
          addRot(pose, 'Ear_L0', 2, 0, 5 + Math.max(0, sway) * 6);
          addRot(pose, 'Ear_R0', 2, 0, -5 - Math.max(0, -sway) * 6);
          addRot(pose, 'Tail0', 10, wag, 0);
          addRot(pose, 'Tail1', 6, wag * 0.85, 0);
          addRot(pose, 'Tail2', 4, wag * 0.7, 0);
          setMorph(pose, 'mouth_smile', 0.42);
        }
        return pose;
      },
    },

    walk: {
      category: 'locomotion', label: 'Walk', duration: 2.34, loop: false, strideDuration: 0.78,
      evaluate(t, opts = {}) {
        const pose = emptyPose();
        if (opts.continuous) {
          applyCanineGait(pose, 1.0, t / 0.78, opts.facingYaw != null ? opts.facingYaw : 82, 'walk');
          return pose;
        }
        const turnStart = 1.52, turnEnd = 2.18;
        if (t < turnStart) {
          applyCanineGait(pose, 1.0, t / 0.78, 82, 'walk');
        } else {
          const u = smooth((t - turnStart) / (turnEnd - turnStart));
          applyCanineGait(pose, 1 - u, t / 0.78, lerp(82, 0, u), 'walk');
          applySitBase(pose, u, t);
          pose.yaw = lerp(82, 0, u);
        }
        return pose;
      },
    },

    trot: {
      category: 'locomotion', label: 'Trot', duration: 2.16, loop: true, strideDuration: 0.54,
      evaluate(t, opts = {}) {
        const pose = emptyPose();
        const yaw = opts.facingYaw != null ? opts.facingYaw : 78;
        applyCanineGait(pose, 1.0, t / 0.54, yaw, 'trot');
        return pose;
      },
    },

    run: {
      category: 'locomotion', label: 'Running', duration: 1.76, loop: true, strideDuration: 0.44,
      evaluate(t, opts = {}) {
        const pose = emptyPose();
        const yaw = opts.facingYaw != null ? opts.facingYaw : 82;
        applyCanineGait(pose, 1.0, t / 0.44, yaw, 'run');
        return pose;
      },
    },

    sneak: {
      category: 'locomotion', label: 'Sneak', duration: 2.6, loop: true, strideDuration: 1.05,
      evaluate(t, opts = {}) {
        const pose = emptyPose();
        const yaw = opts.facingYaw != null ? opts.facingYaw : 78;
        applyCanineGait(pose, 1.0, t / 1.05, yaw, 'sneak');
        return pose;
      },
    },

    // ================= CORE GAME ACTIONS (10) =================
    wave: {
      category: 'core', label: 'Wave', duration: 3.40, loop: false,
      variants: [
        { id: 'high_left', label: 'Left Paw Wave' },
        { id: 'right_shake', label: 'Give Right Paw' },
      ],
      evaluate(t, opts = {}) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const v = resolveVariant(ACTIONS.wave, opts.variant);
        const lift = rampHoldRelease(t, 0.12, 0.50, 2.80, 3.12);
        const wavePhase = clamp((t - 0.50) / 2.25, 0, 1);

        if (v === 'right_shake') {
          // Friendly polite right-paw handshake offer with gentle up-down bounce & opposite head tilt!
          const shakeBob = Math.sin(wavePhase * Math.PI * 5) * bell(wavePhase, 0.0, 1.0);
          addRot(pose, 'Chest', -4 * lift, 6 * lift, 5 * lift);
          addRot(pose, 'Head', -3 * lift, -8 * lift, -11 * lift - shakeBob * 2.5);
          pose.ik.FR = {
            dz: lerp(0.045, 0.48, lift),
            dy: (0.38 + shakeBob * 0.05) * lift,
            absWristAngle: lift > 0.05 ? lerp(-10, -52, lift) + shakeBob * 8 : undefined,
            wristPitch: 0,
            pawPitch: 14 * lift,
            roll: lerp(1.5, -8, lift),
            yaw: -6 * lift,
            weight: 1.0, useSpineFK: true,
          };
        } else {
          const wagArm = Math.sin(wavePhase * Math.PI * 6) * bell(wavePhase, 0.0, 1.0);
          // PHOTO-MATCHED "GIVE PAW / HIGH WAVE" (matching wave2_3.jpg):
          //   - Straight, outstretched front leg raised high to full shoulder height (~50cm!) with crisp forward wrist
          //   - Torso shifts slightly back/right onto planted supporting paw, happy open panting smile!
          addRot(pose, 'Chest', -6 * lift, -6 * lift, -6 * lift);
          addRot(pose, 'Head', -4 * lift, 6 * lift, 10 * lift + wagArm * 3.0);
          pose.ik.FL = {
            dz: lerp(0.045, 0.54, lift),
            dy: (0.48 + wagArm * 0.055) * lift,
            absWristAngle: lift > 0.05 ? lerp(-10, -58, lift) + wagArm * 12 : undefined,
            wristPitch: 0,
            pawPitch: 10 * lift,
            roll: lerp(-1.5, 10 + wagArm * 12, lift),
            yaw: 6 * lift,
            weight: 1.0, useSpineFK: true,
          };
        }

        setMorph(pose, 'happy_eyes', 0.90 * lift);
        setMorph(pose, 'mouth_smile', 0.80 * lift);
        setMorph(pose, 'blush', 0.55 * lift);
        addRot(pose, 'Jaw', 10 * lift, 0, 0);
        const tailWag = Math.sin(t * 11) * 16 * lift;
        addRot(pose, 'Tail0', 0, tailWag, 0);
        addRot(pose, 'Tail1', 0, tailWag * 0.9, 0);
        addRot(pose, 'Tail2', 0, tailWag * 0.7, 0);
        return pose;
      },
    },

    point: {
      category: 'core', label: 'Point', duration: 3.10, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const ext = rampHoldRelease(t, 0.12, 0.46, 2.55, 2.94);
        const pulse = Math.sin(t * 4.5) * 0.015 * ext;

        // Authentic big-dog seated paw-point straight forward & slightly out at chest height (true canine ROM!)
        addRot(pose, 'Chest', 2 * ext, 10 * ext, 3 * ext);
        addRot(pose, 'Head', -2 * ext, 18 * ext, 4 * ext);
        addRot(pose, 'Eye_L', 0, 18 * ext, 0);
        addRot(pose, 'Eye_R', 0, 18 * ext, 0);
        addRot(pose, 'Ear_L0', -8 * ext, 8 * ext, 18 * ext);
        addRot(pose, 'Ear_R0', -8 * ext, -8 * ext, -18 * ext);

        pose.ik.FL = {
          dz: lerp(0.045, 0.50, ext) + pulse,
          dy: 0.36 * ext,
          absWristAngle: ext > 0.05 ? lerp(-10, -52, ext) : undefined,
          wristPitch: 0,
          pawPitch: 14 * ext,
          yaw: 16 * ext,
          roll: lerp(-1.5, 10, ext),
          weight: 1.0, useSpineFK: true,
        };

        setMorph(pose, 'mouth_smile', 0.55 * ext);
        return pose;
      },
    },

    think: {
      category: 'core', label: 'Think', duration: 4.40, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const k = rampHoldRelease(t, 0.18, 0.62, 3.85, 4.22);

        // Iconic curious big-dog head tilt + one ear slightly cocked + gentle hesitant lifted paw (never jabbing chin!)
        addRot(pose, 'Chest', 2 * k, -5 * k, -4 * k);
        addRot(pose, 'Neck0', 2 * k, -4 * k, -8 * k);
        addRot(pose, 'Head', -5 * k, -8 * k, -20 * k);
        addRot(pose, 'Brow_L', 0, 0, -14 * k);
        addRot(pose, 'Brow_R', 0, 0, 10 * k);
        addPos(pose, 'Brow_L', 0, 0.008 * k, 0);
        addRot(pose, 'Ear_L0', -8 * k, 10 * k, 22 * k);
        addRot(pose, 'Ear_R0', 4 * k, 0, -8 * k);

        pose.ik.FL = {
          dz: lerp(0.07, 0.20, k),
          dy: 0.14 * k,
          wristPitch: 46 * k,
          pawPitch: 24 * k,
          roll: lerp(-1.5, 4, k),
          weight: 1.0, useSpineFK: true,
        };

        setMorph(pose, 'sleepy_eyes', 0.68 * k);
        setMorph(pose, 'mouth_mbp', 0.65 * k);
        return pose;
      },
    },

    listen: {
      category: 'core', label: 'Listen', duration: 4.00, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const k = rampHoldRelease(t, 0.15, 0.55, 3.45, 3.85);
        const perkPulse = Math.sin(t * 3.2) * 4 * k;

        addRot(pose, 'Chest', -3 * k, 4 * k, -5 * k);
        addRot(pose, 'Neck0', 0, 0, -10 * k);
        addRot(pose, 'Head', -6 * k, 8 * k, -24 * k);
        addRot(pose, 'Brow_L', 0, 0, 10 * k);
        addRot(pose, 'Brow_R', 0, 0, -10 * k);
        addPos(pose, 'Brow_L', 0, 0.012 * k, 0);
        addPos(pose, 'Brow_R', 0, 0.012 * k, 0);

        // Natural inquisitive canine ear perk (alert forward cock — ZERO horizontal airplane-wing ear!)
        addRot(pose, 'Ear_L0', -10 * k, 12 * k, (20 + perkPulse) * k);
        addRot(pose, 'Ear_L1', 0, 0, (6 + perkPulse * 0.4) * k);
        addRot(pose, 'Ear_R0', 4 * k, 0, -8 * k);
        return pose;
      },
    },

    pencil: {
      category: 'core', label: 'Pencil', duration: 4.00, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const k = rampHoldRelease(t, 0.12, 0.45, 3.55, 3.90);
        pose.pencil = k;

        const drawPhase = clamp((t - 0.55) / 2.85, 0, 1);
        const strokeX = Math.sin(drawPhase * TAU * 3) * k;
        const strokeY = Math.cos(drawPhase * TAU * 6) * k;

        // Clean seated chest-height drawing paw via exact 2-bone IK (never blocking eyes or ripping armpit!)
        addRot(pose, 'Chest', 4 * k, 6 * k, 0);
        addRot(pose, 'Head', (12 + strokeY * 3.0) * k, (10 + strokeX * 4.0) * k, 4 * k);
        addRot(pose, 'Eye_L', 10 * k, 12 * k, 0);
        addRot(pose, 'Eye_R', 10 * k, 12 * k, 0);

        pose.ik.FL = {
          dz: lerp(0.07, 0.33, k) + strokeY * 0.025,
          dy: (0.24 + strokeY * 0.030) * k,
          wristPitch: 36 * k,
          pawPitch: 18 * k,
          roll: lerp(-1.5, 8 + strokeX * 9, k),
          yaw: (8 + strokeX * 8) * k,
          weight: 1.0, useSpineFK: true,
        };
        addRot(pose, 'PropHand_L', 45 * k, 0, 0);

        setMorph(pose, 'mouth_smile', 0.48 * k);
        return pose;
      },
    },

    cheer: {
      category: 'core', label: 'Cheer', duration: 2.88, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);

        const wagEnv = rampHoldRelease(t, 0.02, 0.12, 2.35, 2.72);
        const wag = Math.sin(t * 19.0) * 24 * wagEnv;
        addRot(pose, 'Tail0', 14 * wagEnv, wag, 0);
        addRot(pose, 'Tail1', 10 * wagEnv, wag * 0.9, 0);
        addRot(pose, 'Tail2', 8 * wagEnv, wag * 0.75, 0);

        const cheer = rampHoldRelease(t, 0.42, 0.80, 2.25, 2.66);
        const bL = Math.abs(Math.sin(t * 8.5)) * cheer;
        const bR = Math.abs(Math.sin(t * 8.5 + 0.85)) * cheer;
        const bounce = 0.5 * (bL + bR);

        // PHOTO-MATCHED "SIT PRETTY / BEG" (matching cheer_beg_4.jpg):
        //   - Upright proud torso balanced cleanly over flat plantigrade hind feet
        //   - BOTH front paws tucked COMPACTLY close to the chest with soft relaxed drooping wrists (NOT zombie arms!)
        addRot(pose, 'Hips', -14 * cheer, 0, 0);
        addRot(pose, 'Spine0', -5 * cheer, 0, 0);
        addRot(pose, 'Chest', (-11 - bounce * 4) * cheer, 0, 0);
        addRot(pose, 'Neck0', -4 * cheer, 0, 0);
        addRot(pose, 'Head', (-4 - bounce * 3) * cheer, 0, Math.sin(t * 8.5) * 7 * cheer);

        pose.ik.FL = {
          dz: lerp(0.045, 0.22, cheer),
          dy: (0.40 + bL * 0.085) * cheer,
          wristPitch: 68 * cheer,
          pawPitch: 36 * cheer,
          roll: lerp(-1.5, 6, cheer),
          weight: 1.0, useSpineFK: true,
        };
        pose.ik.FR = {
          dz: lerp(0.045, 0.22, cheer),
          dy: (0.40 + bR * 0.085) * cheer,
          wristPitch: 68 * cheer,
          pawPitch: 36 * cheer,
          roll: lerp(1.5, -6, cheer),
          weight: 1.0, useSpineFK: true,
        };

        for (const side of ['L', 'R']) {
          const s = side === 'L' ? 1 : -1;
          addRot(pose, `Ear_${side}0`, -10 * cheer, 0, s * (18 + bounce * 10) * cheer);
          addRot(pose, `Ear_${side}1`, 0, 0, s * (6 + bounce * 6) * cheer);
        }
        addRot(pose, 'Jaw', (22 + bounce * 5) * cheer, 0, 0);
        addRot(pose, 'Tongue0', -4 * cheer, 0, 0);
        addRot(pose, 'Tongue1', 12 * cheer, 0, 0);
        addRot(pose, 'Flew_L', -5 * cheer, 0, 6 * cheer);
        addRot(pose, 'Flew_R', -5 * cheer, 0, -6 * cheer);

        setMorph(pose, 'happy_eyes', 1.0 * cheer);
        setMorph(pose, 'mouth_smile', 0.92 * cheer);
        setMorph(pose, 'mouth_A', 0.35 * cheer);
        setMorph(pose, 'blush', 0.95 * cheer);
        return pose;
      },
    },

    jump: {
      category: 'core', label: 'Jump', duration: 1.95, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        applyStandBase(pose, 1.0, t);

        // Authentic athletic big-dog soaring leap (deep haunch crouch -> explosive skyward launch with front legs reaching
        // high-forward & hind legs streaming horizontally back -> foreleg-first cushioned landing on Y = 0.000!)
        const crouch = bell(t, 0.00, 0.36);
        const air = bell(t, 0.30, 1.32);
        const airLift = Math.pow(air, 0.72);
        const launch = bell(t, 0.28, 0.82);
        const apex = bell(t, 0.50, 1.12);
        const descend = bell(t, 0.88, 1.36);
        const land = bell(t, 1.24, 1.78);
        const squash = crouch * 0.95 + land * 0.80;

        addPos(pose, 'Root', 0, airLift * 0.39 - squash * 0.14, 0);
        pose.shadowScale = clamp(1 - airLift * 0.46 + squash * 0.14, 0.48, 1.16);

        // Real leaping dog pitch: haunches coiled low on crouch -> steep upward launch arc -> soaring horizontal apex -> nose-down landing!
        addRot(pose, 'Hips', crouch * 14 + land * 8 - launch * 18 + descend * 14, 0, 0);
        addRot(pose, 'Spine0', squash * 7 - launch * 7 + apex * 4, 0, 0);
        addRot(pose, 'Spine1', squash * 6 - launch * 6 + apex * 4, 0, 0);
        addRot(pose, 'Chest', crouch * 4 + land * 8 - launch * 8 + descend * 8, 0, 0);
        addRot(pose, 'Neck0', -crouch * 18 - land * 10 + apex * 14 + descend * 6, 0, 0);
        addRot(pose, 'Head', -crouch * 12 - launch * 10 - apex * 12, 0, air * 4);

        // PHOTO-MATCHED ATHLETIC HURDLE LEAP (matching jump_1.jpg):
        //   - At soaring apex, front forearms & wrists TUCK NEATLY UP under the chest clearing the jump bar,
        //     while hind legs stream straight horizontally backward behind the rump!
        const fDZ = 0.16 * launch + 0.18 * apex + 0.24 * descend;
        const fDY = clamp(0.42 * launch + 0.48 * apex + 0.12 * descend, 0, 0.52);
        const hDZ = -0.34 * launch - 0.46 * apex + 0.04 * descend;
        const hDY = clamp(0.18 * launch + 0.44 * apex + 0.16 * descend, 0, 0.48);
        const fTuck = clamp(Math.max(launch * 0.65, apex), 0, 1);
        const hExt = clamp(Math.max(launch * 0.6, apex), 0, 1);
        const hHock = lerp(0, 76, hExt);
        pose.ik.FL = { dz: fDZ, dy: fDY, wristPitch: 64 * fTuck - 10 * descend, pawPitch: 34 * fTuck, roll: 5 * air, weight: 1.0, useSpineFK: true };
        pose.ik.FR = { dz: fDZ, dy: fDY, wristPitch: 64 * fTuck - 10 * descend, pawPitch: 34 * fTuck, roll: -5 * air, weight: 1.0, useSpineFK: true };
        pose.ik.HL = { dz: hDZ, dy: hDY, absWristAngle: hExt > 0.05 ? hHock : undefined, wristPitch: 0, pawPitch: 162 * hExt, roll: 6 * air, weight: 1.0, useSpineFK: true };
        pose.ik.HR = { dz: hDZ, dy: hDY, absWristAngle: hExt > 0.05 ? hHock : undefined, wristPitch: 0, pawPitch: 162 * hExt, roll: -6 * air, weight: 1.0, useSpineFK: true };

        for (const side of ['L', 'R']) {
          const s = side === 'L' ? 1 : -1;
          addRot(pose, `Ear_${side}0`, 22 * air, 0, s * Math.max(2 * air, 22 * air - 4 * squash));
          addRot(pose, `Ear_${side}1`, 12 * air, 0, s * 16 * air);
        }
        addRot(pose, 'Flew_L', -7 * air, 0, 8 * air);
        addRot(pose, 'Flew_R', -7 * air, 0, -8 * air);

        addRot(pose, 'Tail0', 34 * air, Math.sin(t * 10) * 12 * air, 0);
        addRot(pose, 'Tail1', 12 * air, Math.sin(t * 10) * 10 * air, 0);
        addRot(pose, 'Tail2', 8 * air, Math.sin(t * 10) * 8 * air, 0);
        addRot(pose, 'Jaw', 22 * air, 0, 0);
        addRot(pose, 'Tongue0', -4 * air, 0, 0);
        addRot(pose, 'Tongue1', 14 * air, 0, 0);

        const joy = clamp(crouch * 0.4 + air * 1.1 + land * 0.5, 0, 1);
        setMorph(pose, 'happy_eyes', joy);
        setMorph(pose, 'mouth_smile', joy * 0.95);
        setMorph(pose, 'mouth_A', air * 0.45);
        setMorph(pose, 'blush', joy * 0.85);
        return pose;
      },
    },

    oops: {
      category: 'core', label: 'Oops', duration: 3.40, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const k = rampHoldRelease(t, 0.14, 0.52, 2.85, 3.25);

        // Authentic shy/sheepish big-dog "oops": head dipped low, upward puppy-dog glance, ears flattened back!
        addRot(pose, 'Chest', 10 * k, -4 * k, -4 * k);
        addRot(pose, 'Neck0', 18 * k, -4 * k, -5 * k);
        addRot(pose, 'Head', 18 * k, -6 * k, -10 * k);
        addRot(pose, 'Eye_L', -14 * k, 4 * k, 0);
        addRot(pose, 'Eye_R', -14 * k, 4 * k, 0);
        addRot(pose, 'Brow_L', 0, 0, 22 * k);
        addRot(pose, 'Brow_R', 0, 0, -22 * k);
        addPos(pose, 'Brow_L', 0, 0.010 * k, 0);
        addPos(pose, 'Brow_R', 0, 0.010 * k, 0);

        pose.ik.FL = {
          dz: lerp(0.07, 0.18, k),
          dy: 0.10 * k,
          wristPitch: 44 * k,
          pawPitch: 22 * k,
          roll: lerp(-1.5, -4, k),
          weight: 1.0, useSpineFK: true,
        };

        addRot(pose, 'Ear_L0', 14 * k, 0, 5 * k);
        addRot(pose, 'Ear_R0', 14 * k, 0, -5 * k);
        setMorph(pose, 'sleepy_eyes', 0.85 * k);
        setMorph(pose, 'mouth_sad', 0.65 * k);
        setMorph(pose, 'blush', 1.0 * k);
        return pose;
      },
    },

    sleep: {
      category: 'core', label: 'Sleep', duration: 5.95, loop: false, holdRange: [2.25, 4.65],
      variants: [
        { id: 'sphinx', label: 'Sphinx Flat' },
        { id: 'side_hip', label: 'Side-Hip Sphinx' },
        { id: 'side_sleep', label: 'Lateral Side Sleep' },
        { id: 'curled', label: 'Curled Nap' },
      ],
      evaluate(t, opts = {}) {
        const pose = emptyPose();
        const v = resolveVariant(ACTIONS.sleep, opts.variant);
        const yawn = bell(t, 0.18, 1.30);
        const down = rampHoldRelease(t, 1.15, 2.25, 4.65, 5.72);
        const sleepBreath = Math.sin((t - 2.25) * 2.4) * down;

        // Smooth transition from grounded sit -> grounded big-dog sleep posture!
        applySitBase(pose, 1.0, t);

        if (yawn > 0.01) {
          setMorph(pose, 'sleepy_eyes', 0.95 * yawn);
          setMorph(pose, 'mouth_yawn', 1.0 * yawn);
          addRot(pose, 'Head', -12 * yawn, 0, 0);
          addRot(pose, 'Jaw', 40 * yawn, 0, 0);
          addRot(pose, 'Tongue0', -6 * yawn, 0, 0);
          addRot(pose, 'Tongue1', 28 * yawn, 0, 0);
          addRot(pose, 'Flew_L', -6 * yawn, 0, 6 * yawn);
          addRot(pose, 'Flew_R', -6 * yawn, 0, -6 * yawn);
        }

        if (down > 0.001) {
          if (v === 'side_hip') {
            // SIDE-HIP SPHINX (Real Maremma #1 resting posture!):
            //   - Front chest, shoulders, neck, head & parallel front paws stay 100% STRAIGHT & FLAT on Y = 0!
            //   - Pelvis (Hips) rolls +38° onto the right hip/butt cheek while Spine0/Spine1/Chest smoothly untwist back to 0°!
            //   - Both hind legs sweep cleanly out to the left (+X) resting flat ON TOP of the grass (Y >= 40mm, ZERO collision!)
            const hipPose = emptyPose();
            const transLift = Math.sin(down * Math.PI) * 0.18;
            addPos(hipPose, 'Root', 0, -0.605, 0);
            addRot(hipPose, 'Hips', -3.5, 4, 38);
            addRot(hipPose, 'Spine0', 1.5 + sleepBreath * 0.6, -2, -16);
            addRot(hipPose, 'Spine1', 3.5 + sleepBreath * 0.6, -1, -14);
            addRot(hipPose, 'Chest', 23.5 - sleepBreath * 0.8, -1, -8);
            addRot(hipPose, 'Shoulder_L', -48, 0, 0);
            addRot(hipPose, 'Shoulder_R', -48, 0, 0);
            addRot(hipPose, 'Neck0', 47, 0, 0);
            addRot(hipPose, 'Neck1', 13, 0, 0);
            addRot(hipPose, 'Head', -84 + sleepBreath * 0.5, 6, 8);
            addRot(hipPose, 'Ear_L0', 6, 0, 12);
            addRot(hipPose, 'Ear_R0', 6, 0, -12);

            // Front legs stay 100% STRAIGHT & PARALLEL flat on Y = 0 via exact spine-FK IK!
            hipPose.ik = {
              FL: { dx: 0.025, dz: 0.78, dy: 0.0, absWristAngle: -85, pawPitch: 0, roll: 2, weight: 1.0, useSpineFK: true, lockWorldX: true },
              FR: { dx: -0.025, dz: 0.78, dy: 0.0, absWristAngle: -85, pawPitch: 0, roll: -2, weight: 1.0, useSpineFK: true, lockWorldX: true },
            };

            // Bottom right hind leg (HR) tucked forward & flat out to +X on the grass (Y = 42..95mm);
            // top left hind leg (HL) draped naturally DOWN onto the grass cleanly behind HR (ZERO stiff floating leg, ZERO HL<->HR collision!)
            addRot(hipPose, 'Thigh_R', -88, 28, 58);
            addRot(hipPose, 'Shin_R',   26, -38, 36);
            addRot(hipPose, 'Hock_R',  -42, 0, 0);
            addRot(hipPose, 'HindPaw_R', 16, 0, 0);

            addRot(hipPose, 'Thigh_L',   8, -26, 22);
            addRot(hipPose, 'Shin_L',   48, -10, 8);
            addRot(hipPose, 'Hock_L',  -44, 0, 0);
            addRot(hipPose, 'HindPaw_L', 18, 0, 0);

            // Tail rests softly along the grass behind his right hip (Y >= 55mm)
            addRot(hipPose, 'Tail0', 54, -2, -12);
            addRot(hipPose, 'Tail1', 12,  2,  -4);
            addRot(hipPose, 'Tail2',  6,  4,   0);
            addRot(hipPose, 'Tail3',  4,  4,   0);
            setMorph(hipPose, 'blink_L', 1.0);
            setMorph(hipPose, 'blink_R', 1.0);
            return makeIKBlendPose(pose, hipPose, down, transLift);
          } else if (v === 'side_sleep') {
            // LATERAL SIDE SLEEP (Deeply relaxed big-dog nap lying completely on his right flank!):
            //   - Exact post-IK transition via makeIKBlendPose(sitPose, sidePose, down, transLift) -> ZERO floor dip!
            //   - Right flank & right cheek rest gently ON TOP of Y = 0 (Chest Y~180mm, Head Y~150mm)!
            const sidePose = emptyPose();
            const transLift = Math.sin(down * Math.PI) * 0.15;
            addPos(sidePose, 'Root', 0, -0.595, 0);
            addRot(sidePose, 'Hips', -2, 0, 82);
            addRot(sidePose, 'Spine0', 4 + sleepBreath * 0.7, -3, 0);
            addRot(sidePose, 'Spine1', 5 + sleepBreath * 0.7, -3, 0);
            addRot(sidePose, 'Chest', 4 - sleepBreath * 1.1, -3, 0);
            addRot(sidePose, 'Shoulder_L', -10, 0, 0);
            addRot(sidePose, 'Shoulder_R', -10, 0, 0);
            addRot(sidePose, 'Neck0', 12, -10, -4);
            addRot(sidePose, 'Neck1', 6, -6, -4);
            addRot(sidePose, 'Head', 12 + sleepBreath * 0.5, -14, -10);
            addRot(sidePose, 'Ear_L0', 8, 0, 4);
            addRot(sidePose, 'Ear_R0', 26, 0, -8);

            // Bottom right legs (FR, HR): stretched relaxed forward-left flat ON TOP of grass (soft limp wrists/paws!)
            addRot(sidePose, 'UpperArm_R', -38, 0, 22);
            addRot(sidePose, 'ForeArm_R',   30, 0, 0);
            addRot(sidePose, 'Wrist_R',     24, 0, 0);
            addRot(sidePose, 'Paw_R',       20, 0, 0);
            addRot(sidePose, 'Thigh_R',    -62, 0, 24);
            addRot(sidePose, 'Shin_R',      52, 0, 0);
            addRot(sidePose, 'Hock_R',     -34, 0, 0);
            addRot(sidePose, 'HindPaw_R',   22, 0, 0);

            // Top left legs (FL, HL): resting softly angled downward cleanly above FR/HR (limp relaxed paws!)
            addRot(sidePose, 'UpperArm_L', -22, 0, -6);
            addRot(sidePose, 'ForeArm_L',   38, 0, 0);
            addRot(sidePose, 'Wrist_L',     28, 0, 0);
            addRot(sidePose, 'Paw_L',       22, 0, 0);
            addRot(sidePose, 'Thigh_L',    -24, 0, -14);
            addRot(sidePose, 'Shin_L',      44, 0, 0);
            addRot(sidePose, 'Hock_L',     -26, 0, 0);
            addRot(sidePose, 'HindPaw_L',   22, 0, 0);

            // Tail drapes straight & relaxed behind the rump cleanly above Y = 0
            addRot(sidePose, 'Tail0', 30, -8, -4);
            addRot(sidePose, 'Tail1', 14, -6,  0);
            addRot(sidePose, 'Tail2',  8, -4,  0);
            addRot(sidePose, 'Tail3',  4,  0,  0);
            setMorph(sidePose, 'blink_L', 1.0);
            setMorph(sidePose, 'blink_R', 1.0);
            return makeIKBlendPose(pose, sidePose, down, transLift);
          } else if (v === 'curled') {
            // CURLED DONUT NAP: cozy horizontal C-curved Maremma sleeping on the grass with tail wrapped toward his flank!
            // Untwist Spine0 back to level (0° roll) BEFORE yawing Spine1/Chest/Neck horizontally so Chest & Head rest low on grass!
            const curlPose = emptyPose();
            const transLift = Math.sin(down * Math.PI) * 0.19;
            addPos(curlPose, 'Root', 0, -0.585, 0);
            addRot(curlPose, 'Hips', -3, 6, 38);
            addRot(curlPose, 'Spine0', 4 + sleepBreath * 0.6, 10, -34);
            addRot(curlPose, 'Spine1', 6 + sleepBreath * 0.6, 18, -4);
            addRot(curlPose, 'Chest', 21 - sleepBreath * 0.9, 18, 0);
            addRot(curlPose, 'Shoulder_L', -48, 0, 0);
            addRot(curlPose, 'Shoulder_R', -48, 0, 0);
            addRot(curlPose, 'Neck0', 44, 20, 0);
            addRot(curlPose, 'Neck1', 14, 12, 0);
            addRot(curlPose, 'Head', -82 + sleepBreath * 0.5, 18, 10);
            addRot(curlPose, 'Ear_L0', 8, 0, 6);
            addRot(curlPose, 'Ear_R0', 8, 0, -6);

            // Front legs tucked NATURALLY forward-flat along the grass beside his curved chest/chin
            // (smooth shoulder flow + paws resting gently parallel with ZERO chest-crease stretch!)
            addRot(curlPose, 'UpperArm_L', -68, 10, 6);
            addRot(curlPose, 'ForeArm_L',   12, 0, 0);
            addRot(curlPose, 'Wrist_L',     24, 0, 0);
            addRot(curlPose, 'Paw_L',       34, 0, 0);

            addRot(curlPose, 'UpperArm_R', -70, 6, -4);
            addRot(curlPose, 'ForeArm_R',   14, 0, 0);
            addRot(curlPose, 'Wrist_R',     24, 0, 0);
            addRot(curlPose, 'Paw_R',       34, 0, 0);

            // Hind legs tucked horizontally out to his left (+X) resting softly DOWN on the grass cleanly separated!
            addRot(curlPose, 'Thigh_R', -88, 28, 58);
            addRot(curlPose, 'Shin_R',   26, -38, 36);
            addRot(curlPose, 'Hock_R',  -42, 0, 0);
            addRot(curlPose, 'HindPaw_R', 16, 0, 0);

            addRot(curlPose, 'Thigh_L',   8, -26, 22);
            addRot(curlPose, 'Shin_L',   48, -10, 8);
            addRot(curlPose, 'Hock_L',  -44, 0, 0);
            addRot(curlPose, 'HindPaw_L', 18, 0, 0);

            // Tail wraps warmly forward around his left side cleanly above Y = 0!
            addRot(curlPose, 'Tail0', 64, 22, -12);
            addRot(curlPose, 'Tail1', 22, 22, -6);
            addRot(curlPose, 'Tail2', 14, 22,  0);
            addRot(curlPose, 'Tail3',  8, 20,  0);
            addRot(curlPose, 'Tail4',  6, 16,  0);
            setMorph(curlPose, 'blink_L', 1.0);
            setMorph(curlPose, 'blink_R', 1.0);
            return makeIKBlendPose(pose, curlPose, down, transLift);
          } else {
            // SPHINX FLAT (Default canonical v65 low-profile gravity-stretched big-dog sleep):
            //   - Entire spine, thoracic ribcage, withers, neck & head yield fully to gravity, stretching
            //     STRAIGHT AND FLAT along the floor with ZERO neck-base hump and ZERO sharp cervical bend!
            //   - Scapulae (Shoulder_L/R) glide naturally upward & forward along the grounded ribcage (just like
            //     a real dog lying flat on its elbows!), keeping UpperArm/ForeArm/Wrist/Paw cleanly ABOVE Y = 0!
            addPos(pose, 'Root', 0, -0.105 * down, 0);
            addRot(pose, 'Hips', 37.5 * down, 0, 0);
            addRot(pose, 'Spine0', (3.5 + sleepBreath * 0.6) * down, 0, 0);
            addRot(pose, 'Spine1', (5.5 + sleepBreath * 0.6) * down, 0, 0);
            addRot(pose, 'Chest', (7.5 - sleepBreath * 0.8) * down, 0, 0);
            // Natural canine scapular protraction/elevation when lying flat on elbows (keeps shoulder & elbow cleanly ABOVE Y = 0!)
            addRot(pose, 'Shoulder_L', -44 * down, 0, 0);
            addRot(pose, 'Shoulder_R', -44 * down, 0, 0);
            // Neck flows straight, long, and completely flat out of the lowered withers right onto the floor!
            addRot(pose, 'Neck0', 30 * down, 0, 0);
            addRot(pose, 'Neck1', 5 * down, 0, 0);
            addRot(pose, 'Head', (-88 + sleepBreath * 0.5) * down, 5 * down, 10 * down);
            addRot(pose, 'Ear_L0', 6 * down, 0, 8 * down);
            addRot(pose, 'Ear_R0', 6 * down, 0, -8 * down);

            // Front elbows, forearms & paws stretched neatly PARALLEL and FLAT on Y = 0 right beneath resting chin!
            pose.ik.FL = { dx: 0.025 * down, dz: lerp(0.045, 0.78, down), dy: 0.0, absWristAngle: lerp(-10, -85, down), pawPitch: 0, roll: lerp(-1.5, 2, down), weight: 1.0, useSpineFK: true, lockWorldX: true };
            pose.ik.FR = { dx: -0.025 * down, dz: lerp(0.045, 0.78, down), dy: 0.0, absWristAngle: lerp(-10, -85, down), pawPitch: 0, roll: lerp(1.5, -2, down), weight: 1.0, useSpineFK: true, lockWorldX: true };
            // Hind legs tucked low alongside the grounded flanks with ENTIRE hind foot (hock + metatarsus + paw) FLAT on Y = 0!
            pose.ik.HL = { dz: lerp(0.44, 0.38, down), dy: 0.0, absWristAngle: -88.0, pawPitch: 0, yaw: lerp(13, 18, down), roll: lerp(7, 6, down), weight: 1.0, useSpineFK: true };
            pose.ik.HR = { dz: lerp(0.44, 0.38, down), dy: 0.0, absWristAngle: -88.0, pawPitch: 0, yaw: lerp(-13, -18, down), roll: lerp(-7, -6, down), weight: 1.0, useSpineFK: true };

            // Tail rests low & relaxed curving softly along Y = 0 behind the hips
            addRot(pose, 'Tail0', -18 * down,  -6 * down, 0);
            addRot(pose, 'Tail1', -18 * down,   0 * down, 0);
            addRot(pose, 'Tail2', -12 * down,   2 * down, 0);
            addRot(pose, 'Tail3',  -8 * down,   2 * down, 0);
            addRot(pose, 'Tail4',  -2 * down,   4 * down, 0);
          }

          setMorph(pose, 'blink_L', 1.0 * down);
          setMorph(pose, 'blink_R', 1.0 * down);
        }
        return pose;
      },
    },

    talk: {
      category: 'core', label: 'Talk', duration: 3.6, loop: true,
      evaluate(t) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const nod = Math.sin(t * 4.4) * 5.5;
        const turn = Math.sin(t * 2.1) * 8.0;
        const tilt = Math.cos(t * 2.7) * 5.0;
        const gest = Math.max(0, Math.sin(t * 3.1));

        addRot(pose, 'Chest', (-3 + nod * 0.3) * 1, turn * 0.3, tilt * 0.25);
        addRot(pose, 'Head', (-2 + nod) * 1, turn, tilt);
        addPos(pose, 'Brow_L', 0, 0.008 * Math.abs(Math.sin(t * 2.8)), 0);
        addPos(pose, 'Brow_R', 0, 0.008 * Math.abs(Math.sin(t * 2.8)), 0);

        // Gentle expressive conversational paw accent via clean 2-bone IK (never stiff sideways flipper!)
        pose.ik.FL = {
          dz: lerp(0.045, 0.16, gest),
          dy: 0.08 * gest,
          wristPitch: 26 * gest,
          pawPitch: 14 * gest,
          roll: lerp(-1.5, 4, gest),
          weight: 1.0, useSpineFK: true,
        };
        addRot(pose, 'Jaw', (8 + Math.abs(Math.sin(t * 7.5)) * 8), 0, 0);

        addRot(pose, 'Ear_L0', 0, 0, 8 + nod * 0.8);
        addRot(pose, 'Ear_R0', 0, 0, -8 - nod * 0.8);
        addRot(pose, 'Tail0', 0, Math.sin(t * 6.5) * 10, 0);
        setMorph(pose, 'mouth_smile', 0.42);
        return pose;
      },
    },

    // ================= CANINE BEHAVIORS & EMOTES (12) =================
    play_bow: {
      category: 'emote', label: 'Play Bow', duration: 3.40, loop: false,
      variants: [
        { id: 'classic', label: 'Classic Play Bow' },
        { id: 'pounce', label: 'Bouncy Pounce Bow' },
      ],
      evaluate(t, opts = {}) {
        const pose = emptyPose();
        const v = resolveVariant(ACTIONS.play_bow, opts.variant);
        const k = rampHoldRelease(t, 0.14, 0.56, 2.75, 3.25);
        const wag = Math.sin(t * 17.0) * 28 * k;
        const pounceHop = v === 'pounce' ? (bell(t, 0.14, 0.50) + bell(t, 1.35, 1.75)) : 0;
        const hop = Math.sin(t * 8.5) * 0.008 * k + pounceHop * 0.045;
        const headDodge = v === 'pounce' ? Math.sin(t * 6.5) * 14 * k : 0;

        pose.yaw = 32 * k;
        // AUTHENTIC PHOTO-MATCHED CANINE PLAY BOW:
        //   - Rump stays HIGH in the air (~68cm, hind legs extended & ready to spring!)
        //   - Steep ~33° downward bridge from high rump straight down to grounded elbows & forearms FLAT on the grass (zero belly-fur pull!)
        //   - Head lifted brightly forward looking up at play partner with happy panting smile & high wagging tail!
        addPos(pose, 'Root', 0, (-0.024 + hop) * k, 0);
        addRot(pose, 'Hips', (14 - pounceHop * 6) * k, 0, 0);
        addRot(pose, 'Spine0', 8 * k, 0, 0);
        addRot(pose, 'Spine1', 7 * k, 0, 0);
        addRot(pose, 'Chest', (5 - pounceHop * 8) * k, headDodge * 0.25, 0);
        addRot(pose, 'Neck0', -30 * k, headDodge * 0.4, 0);
        addRot(pose, 'Neck1', -12 * k, 0, 0);
        addRot(pose, 'Head', (-10 - pounceHop * 6) * k, -18 * k + headDodge, (6 + headDodge * 0.5) * k);
        addRot(pose, 'Eye_L', 0, -12 * k, 0);
        addRot(pose, 'Eye_R', 0, -12 * k, 0);

        for (const side of ['L', 'R']) {
          const s = side === 'L' ? 1 : -1;
          addRot(pose, `Shoulder_${side}`, -18 * k, 0, s * 4 * k);
          addRot(pose, `Ear_${side}0`, (-10 - pounceHop * 8) * k, 0, s * (16 + Math.abs(wag) * 0.22 + pounceHop * 14) * k);
          addRot(pose, `Ear_${side}1`, 0, 0, s * (6 + pounceHop * 10) * k);
        }
        // Forearms & elbows stretched FLAT forward on the grass (dz=+0.31, absWristAngle=-80° -> clean elbows right on grass!)
        const bowWrist = lerp(-12, -80, k * (1 - pounceHop * 0.6));
        pose.ik = {
          FL: { dz: (0.31 - pounceHop * 0.08) * k, dy: pounceHop * 0.14, absWristAngle: bowWrist, pawPitch: pounceHop * 16, roll: 5 * k, weight: 1.0, useSpineFK: true },
          FR: { dz: (0.31 - pounceHop * 0.08) * k, dy: pounceHop * 0.14, absWristAngle: bowWrist, pawPitch: pounceHop * 16, roll: -5 * k, weight: 1.0, useSpineFK: true },
          HL: { dz: -0.05 * k, dy: 0.0, wristPitch: 6 * k, pawPitch: 0, weight: 1.0, useSpineFK: true },
          HR: { dz: -0.05 * k, dy: 0.0, wristPitch: 6 * k, pawPitch: 0, weight: 1.0, useSpineFK: true },
        };

        // High enthusiastic plumed tail wag (+pitchX = UP behind rump!)
        addRot(pose, 'Tail0', 44 * k, wag, 0);
        addRot(pose, 'Tail1', 20 * k, wag * 0.9, 0);
        addRot(pose, 'Tail2', 12 * k, wag * 0.8, 0);

        setMorph(pose, 'mouth_smile', 0.88 * k);
        setMorph(pose, 'blush', 0.65 * k);
        pose.pant = 0.85 * k;
        return pose;
      },
    },

    happy_spin: {
      category: 'emote', label: 'Happy Spin', duration: 2.20, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        const k = rampHoldRelease(t, 0.06, 0.28, 1.75, 2.08);
        const spinU = smooth(clamp((t - 0.14) / 1.55, 0, 1));
        const stepPhase = t / 0.34;

        // Joyful 360-degree trot-in-place spin!
        applyCanineGait(pose, k, stepPhase, 0, 'trot');
        applySitBase(pose, 1 - k, t);
        pose.yaw = spinU * 360;

        // Lean playfully into the spin & smile huge!
        addRot(pose, 'Spine0', 0, 10 * k, 0);
        addRot(pose, 'Chest', 0, 14 * k, 0);
        addRot(pose, 'Head', -8 * k, 18 * k, 8 * k);
        setMorph(pose, 'happy_eyes', 0.95 * k);
        setMorph(pose, 'mouth_smile', 0.95 * k);
        setMorph(pose, 'blush', 0.90 * k);
        return pose;
      },
    },

    scratch_ear: {
      category: 'emote', label: 'Scratch Ear', duration: 3.50, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const k = rampHoldRelease(t, 0.14, 0.56, 2.85, 3.30);
        const scratchEnv = rampHoldRelease(t, 0.52, 0.72, 2.70, 2.95);
        const scratch = Math.sin(t * 32.0) * scratchEnv;

        // PHOTO-MATCHED SEATED EAR SCRATCH (matching scratch_ear.jpg!):
        //   - Hips roll +20° onto the planted RIGHT hip (lifting LEFT hip high off floor!)
        //   - Face stays 100% VISIBLE, UP, and GRINNING BLISSFULLY toward camera (Jaw +20°, zero backward neck twist!)
        //   - Left Hind Leg lifts CLEANLY OUTSIDE the ribcage in the iconic real-dog HIGH-KNEE V-BEND with hind toes
        //     reaching HIGH UP beside the neck/ear crease (ZERO body clipping, 3 planted paws rock-solid on Y=0!)
        addPos(pose, 'Root', 0, 0.024 * k, 0);
        addRot(pose, 'Hips', 8 * k, 0, 20 * k);
        addRot(pose, 'Spine0', 4 * k, 4 * k, -10 * k);
        addRot(pose, 'Spine1', 4 * k, 4 * k, -8 * k);
        addRot(pose, 'Chest', 6 * k, 6 * k, -8 * k);
        addRot(pose, 'Neck0', 14 * k, 6 * k, -14 * k);
        addRot(pose, 'Neck1', 6 * k, 4 * k, -8 * k);
        addRot(pose, 'Head', -14 * k, -6 * k, (-12 + scratch * 5.0) * k);

        // Lock BOTH planted front paws + right hind foot cleanly on Y = 0.000
        pose.ik.FL = { dx: 0.02 * k, dz: 0.045, dy: 0.0, wristPitch: 0, pawPitch: 0, weight: 1.0, useSpineFK: true, lockWorldX: true };
        pose.ik.FR = { dx: -0.02 * k, dz: 0.045, dy: 0.0, wristPitch: 0, pawPitch: 0, weight: 1.0, useSpineFK: true, lockWorldX: true };
        pose.ik.HR = { dz: 0.44, dy: 0.014, absWristAngle: -88.0, pawPitch: 0, yaw: -13, roll: -7, weight: 1.0, useSpineFK: true };

        // Left ear flutters dynamically with each rapid hind-paw scratch stroke!
        addRot(pose, 'Ear_L0', 8 * k, 0, (6 + scratch * 16) * k);
        addRot(pose, 'Ear_L1', 0, 0, (scratch * 16) * k);
        addRot(pose, 'Ear_R0', 6 * k, 0, -6 * k);

        // Iconic real-dog HIGH-KNEE V-BEND cleanly OUTSIDE the left ribcage reaching HIGH UP & FORWARD toward Ear_L!
        pose.ik.HL = { dz: 0.44, dy: 0.008, absWristAngle: -88.0, pawPitch: 0, yaw: 13, roll: 7, weight: 1.0 - k, useSpineFK: true };
        addRot(pose, 'Thigh_L', (-92 + scratch * 8) * k, -12 * k, 20 * k);
        addRot(pose, 'Shin_L',  (36 - scratch * 14) * k, 0, 0);
        addRot(pose, 'Hock_L',  (-52 + scratch * 18) * k, 0, 0);
        addRot(pose, 'HindPaw_L', (20 + scratch * 10) * k, 0, 0);

        addRot(pose, 'Jaw', 20 * k, 0, 0);
        addRot(pose, 'Tongue0', -3 * k, 0, 0);
        addRot(pose, 'Tongue1', 12 * k, 0, 0);
        setMorph(pose, 'happy_eyes', 1.0 * k);
        setMorph(pose, 'mouth_smile', 0.85 * k);
        setMorph(pose, 'blush', 0.60 * k);
        return pose;
      },
    },

    shake_off: {
      category: 'emote', label: 'Shake Off', duration: 2.50, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        applyStandBase(pose, 1.0, t);
        // Dickerson & Hu (2012, Georgia Tech) Wet-Dog Shake biomechanics for a 40 kg Maremma:
        //   - Tuned resonant frequency: 4.3 Hz (27.0 rad/s)!
        //   - Large traveling torsion wave from Head (±54°) -> Neck (±34°) -> Chest (±26°) -> Spine (±20°) -> Hips (±14°) -> Tail!
        //   - Ears fling HORIZONTALLY outward with cascading 2-stage tip lag (NEVER flipping vertically into bat-horns!)
        //   - Overhanging upper lip flaps (flews) whip out of phase while mouth stays softly covered!
        const freq = 27.0;
        const wave = (delay, amp) => {
          const env = rampHoldRelease(t, 0.14 + delay, 0.34 + delay, 1.66 + delay, 2.04 + delay);
          return Math.sin((t - delay) * freq) * amp * env;
        };

        // Remember spine bone rolls SUM cumulatively (Hips + Spine0 + Spine1 + Chest -> ~24° chest roll, ±54° head roll!)
        // Keeps shoulders cleanly within leg-reach so ALL 4 grounded paws stay 100.0% welded to the floor (<1mm 3D drift)!
        const rHead  = wave(0.00, 44);
        const rNeck  = wave(0.04, 24);
        const rChest = wave(0.085, 7);
        const rSpine = wave(0.13, 5);
        const rHips  = wave(0.175, 5);
        const envAll = rampHoldRelease(t, 0.10, 0.30, 1.80, 2.16);

        // Classic horizontal wet-dog neck extension + slightly braced wide paws locked on Y = 0!
        addPos(pose, 'Root', 0, -0.070 * envAll, 0);
        addRot(pose, 'Head', 10 * envAll, rHead * 0.22, rHead);
        addRot(pose, 'Neck0', 16 * envAll, rNeck * 0.15, rNeck);
        addRot(pose, 'Neck1', 6 * envAll, 0, rNeck * 0.45);
        addRot(pose, 'Chest', 4 * envAll, 0, rChest);
        addRot(pose, 'Spine1', 0, 0, rSpine);
        addRot(pose, 'Spine0', 0, 0, rSpine * 0.8);
        addRot(pose, 'Hips', 0, 0, rHips);

        // Pin ALL 4 paws in ALL 3 AXES (X, Y, Z) with exact quaternion flat-sole lock (ZERO skating, ZERO toe floor-phasing!)
        pose.ik.FL = { dx: 0.0, dz: 0.0, dy: 0, wristPitch: 0, pawPitch: 0, weight: 1, useSpineFK: true, lockWorldX: true };
        pose.ik.FR = { dx: 0.0, dz: 0.0, dy: 0, wristPitch: 0, pawPitch: 0, weight: 1, useSpineFK: true, lockWorldX: true };
        pose.ik.HL = { dx: 0.0, dz: 0.0, dy: 0, wristPitch: 0, pawPitch: 0, weight: 1, useSpineFK: true, lockWorldX: true };
        pose.ik.HR = { dx: 0.0, dz: 0.0, dy: 0, wristPitch: 0, pawPitch: 0, weight: 1, useSpineFK: true, lockWorldX: true };

        // Floppy horizontal centrifugal ear whip matching real shaking Golden Retriever (strictly OUTSIDE skull!)
        const earLag1 = wave(0.055, 22);
        const earLag2 = wave(0.085, 22);
        addRot(pose, 'Ear_L0', 10 * envAll, 0, clamp(24 * envAll + earLag1, 4 * envAll, 48));
        addRot(pose, 'Ear_L1', 6 * envAll, 0, clamp(10 * envAll + earLag2 * 0.70, 2 * envAll, 32));
        addRot(pose, 'Ear_L2', 0, 0, clamp(4 * envAll + earLag2 * 0.60, 0, 24));
        addRot(pose, 'Ear_R0', 10 * envAll, 0, clamp(-24 * envAll + earLag1, -48, -4 * envAll));
        addRot(pose, 'Ear_R1', 6 * envAll, 0, clamp(-10 * envAll + earLag2 * 0.70, -32, -2 * envAll));
        addRot(pose, 'Ear_R2', 0, 0, clamp(-4 * envAll + earLag2 * 0.60, -24, 0));

        // Independent fleshy upper lip flaps (flews) whipping out of phase while mouth stays softly covered (Jaw 3°)!
        const flewFlap = wave(0.04, 18);
        addRot(pose, 'Flew_L', -4 * envAll, 0, 8 * envAll + flewFlap);
        addRot(pose, 'Flew_R', -4 * envAll, 0, -8 * envAll + flewFlap);
        addRot(pose, 'Jaw', 3 * envAll, 0, 0);
        addRot(pose, 'BandanaTail_L', 18 * envAll, 0, wave(0.08, 28));
        addRot(pose, 'BandanaTail_R', 18 * envAll, 0, wave(0.08, 28));

        for (let i = 0; i < 5; i++) {
          addRot(pose, `Tail${i}`, 6 * envAll, wave(0.22 + i * 0.03, 24 + i * 5), 0);
        }
        setMorph(pose, 'blink_L', 1.0 * envAll);
        setMorph(pose, 'blink_R', 1.0 * envAll);

        // Proud refreshed head lift at the end!
        const finish = bell(t, 2.00, 2.48);
        addRot(pose, 'Head', -10 * finish, 0, 0);
        setMorph(pose, 'mouth_smile', 0.65 * finish);
        return pose;
      },
    },

    sniff: {
      category: 'emote', label: 'Sniff', duration: 3.40, loop: false,
      variants: [
        { id: 'ground', label: 'Ground Sniff' },
        { id: 'air', label: 'Scent the Breeze' },
        { id: 'wide_arc', label: 'Track Trail Arc' },
      ],
      evaluate(t, opts = {}) {
        const pose = emptyPose();
        applyStandBase(pose, 1.0, t);
        const v = resolveVariant(ACTIONS.sniff, opts.variant);
        const k = rampHoldRelease(t, 0.14, 0.56, 2.80, 3.25);
        const sniffPulse = Math.sin(t * 24.0) * rampHoldRelease(t, 0.50, 0.68, 2.70, 2.95);
        const bob = sniffPulse * 3.5;

        if (v === 'air') {
          // SCENT THE BREEZE: proud standing pose with nose lifted high sniffing the wind left-to-right!
          const airSweep = Math.sin(t * 2.4) * 24 * k;
          addRot(pose, 'Chest', -5 * k, airSweep * 0.15, 0);
          addRot(pose, 'Neck0', -16 * k, airSweep * 0.35, 0);
          addRot(pose, 'Neck1', -10 * k, airSweep * 0.25, 0);
          addRot(pose, 'Head', (-22 + bob * 0.7) * k, airSweep * 0.40, airSweep * 0.14);
          addRot(pose, 'Ear_L0', -10 * k, 8 * k, 16 * k);
          addRot(pose, 'Ear_R0', -10 * k, -8 * k, -16 * k);
          addRot(pose, 'Flew_L', (-5 - Math.abs(sniffPulse) * 6) * k, 0, (4 + sniffPulse * 6) * k);
          addRot(pose, 'Flew_R', (-5 - Math.abs(sniffPulse) * 6) * k, 0, (-4 - sniffPulse * 6) * k);
          const wag = Math.sin(t * 6.5) * 10 * k;
          addRot(pose, 'Tail0', 26 * k, wag, 0);
          addRot(pose, 'Tail1', 14 * k, wag * 0.85, 0);
          return pose;
        }

        const sweep = v === 'wide_arc'
          ? (Math.sin(t * 2.2) * 32 * k)
          : (Math.sin(t * 3.2) * 20 * k);
        const fig8 = v === 'wide_arc' ? Math.sin(t * 4.4) * 5 * k : 0;

        // PHOTO-MATCHED GROUND SNIFF (matching sniff.jpg!):
        //   - ALL FOUR LEGS STAY STRAIGHT & VERTICAL (zero crumpled knees!)
        //   - Neck stretches STRAIGHT DOWN-AND-FORWARD ahead of the front paws, with Head slightly un-tucked (-26°)
        //     so the nose points DOWN & FORWARD right onto the grass blades (NEVER curled backward into chest!)
        pose.yaw = 26 * k;
        addPos(pose, 'Root', 0, -0.095 * k, 0);
        addRot(pose, 'Hips', 7 * k, 0, 0);
        addRot(pose, 'Spine0', 7 * k, 0, 0);
        addRot(pose, 'Spine1', 8 * k, 0, 0);
        addRot(pose, 'Chest', 17 * k, sweep * 0.14, 0);
        addRot(pose, 'Shoulder_L', -17 * k, 0, 0);
        addRot(pose, 'Shoulder_R', -17 * k, 0, 0);
        addRot(pose, 'Neck0', (48 + bob * 0.5 + fig8 * 0.6) * k, sweep * 0.42, 0);
        addRot(pose, 'Neck1', 14 * k, sweep * 0.25, 0);
        addRot(pose, 'Head', (-28 + bob + fig8) * k, sweep * 0.32, 0);
        addRot(pose, 'Ear_L0', 8 * k, 0, 4 * k);
        addRot(pose, 'Ear_R0', 8 * k, 0, -4 * k);
        addRot(pose, 'Flew_L', (-4 - Math.abs(sniffPulse) * 5) * k, 0, (3 + sniffPulse * 5) * k);
        addRot(pose, 'Flew_R', (-4 - Math.abs(sniffPulse) * 5) * k, 0, (-3 - sniffPulse * 5) * k);

        // Straight, sturdy, slightly staggered standing legs locked in 3D on Y = 0.000 (1:1 with sniff.jpg!)
        pose.ik.FL = { dx: 0.02 * k, dz: -0.04 * k, dy: 0, wristPitch: 0, pawPitch: 0, weight: 1, useSpineFK: true, lockWorldX: true };
        pose.ik.FR = { dx: -0.02 * k, dz: -0.10 * k, dy: 0, wristPitch: 0, pawPitch: 0, weight: 1, useSpineFK: true, lockWorldX: true };
        pose.ik.HL = { dx: 0.0, dz: 0.0, dy: 0, wristPitch: 0, pawPitch: 0, weight: 1, useSpineFK: true, lockWorldX: true };
        pose.ik.HR = { dx: 0.0, dz: 0.0, dy: 0, wristPitch: 0, pawPitch: 0, weight: 1, useSpineFK: true, lockWorldX: true };

        const wag = Math.sin(t * 9.5) * 16 * k;
        addRot(pose, 'Tail0', 22 * k, wag, 0);
        addRot(pose, 'Tail1', 12 * k, wag * 0.9, 0);
        addRot(pose, 'Tail2', 8 * k, wag * 0.8, 0);
        return pose;
      },
    },

    bark: {
      category: 'emote', label: 'Bark', duration: 2.10, loop: false,
      variants: [
        { id: 'double', label: 'Double Woof' },
        { id: 'play_bark', label: 'Playful Yip-Bark' },
        { id: 'alert_deep', label: 'Deep Guard Bark' },
      ],
      evaluate(t, opts = {}) {
        const pose = emptyPose();
        const v = resolveVariant(ACTIONS.bark, opts.variant);
        applyStandBase(pose, 1.0, t);

        const ballistic = (t0, peakT, t1) => {
          if (t <= t0 || t >= t1) return 0;
          if (t < peakT) return easeOut((t - t0) / Math.max(1e-4, peakT - t0));
          return Math.pow(1 - (t - peakT) / Math.max(1e-4, t1 - peakT), 1.5);
        };

        let b, bJaw, prep, alert, bTilt, bowAmt = 0;
        if (v === 'play_bark') {
          // 3 quick happy bouncy barks in a mini play-crouch!
          const p1 = ballistic(0.20, 0.30, 0.56);
          const p2 = ballistic(0.64, 0.74, 1.02);
          const p3 = ballistic(1.12, 1.24, 1.58);
          b = Math.max(p1, p2, p3);
          bJaw = Math.max(ballistic(0.21, 0.29, 0.50), ballistic(0.65, 0.73, 0.94), ballistic(1.13, 1.23, 1.48));
          prep = bell(t, 0.04, 0.24) + bell(t, 0.52, 0.68) + bell(t, 0.98, 1.16);
          alert = rampHoldRelease(t, 0.04, 0.20, 1.65, 2.02);
          bTilt = (p1 - p2 + p3) * 8;
          bowAmt = alert * 0.55;
        } else if (v === 'alert_deep') {
          // One big powerful deep Maremma flock-guardian bark with forward weight lunge!
          const bBig = ballistic(0.38, 0.54, 1.15);
          b = bBig * 1.15;
          bJaw = ballistic(0.39, 0.54, 1.06) * 1.10;
          prep = bell(t, 0.06, 0.42) * 1.25;
          alert = rampHoldRelease(t, 0.04, 0.28, 1.60, 2.02);
          bTilt = 0;
        } else {
          const b1 = ballistic(0.24, 0.36, 0.68);
          const b2 = ballistic(0.88, 1.00, 1.38);
          b = Math.max(b1, b2);
          bJaw = Math.max(ballistic(0.25, 0.35, 0.60), ballistic(0.89, 0.99, 1.30));
          prep = bell(t, 0.04, 0.27) + bell(t, 0.68, 0.92);
          alert = rampHoldRelease(t, 0.04, 0.22, 1.65, 2.02);
          bTilt = (b1 - b2) * 5;
        }

        addPos(pose, 'Root', 0, (-0.032 * prep + 0.018 * b - 0.010 * alert - 0.045 * bowAmt), 0);
        addRot(pose, 'Hips', (3 * prep - 3 * b + 8 * bowAmt), 0, 0);
        addRot(pose, 'Spine1', (3 * prep - 4 * b + 6 * bowAmt), 0, 0);
        addRot(pose, 'Chest', (7 * prep - 7 * b - 2 * alert + 6 * bowAmt), 0, 0);
        addRot(pose, 'Neck0', (8 * prep - 6 * b - 3 * alert - 16 * bowAmt), 0, 0);
        addRot(pose, 'Neck1', (4 * prep - 3 * b - 6 * bowAmt), 0, 0);
        addRot(pose, 'Head', (8 * prep - 8 * b - 6 * bowAmt), 0, bTilt);

        const hop = v === 'alert_deep'
          ? ballistic(0.40, 0.54, 0.96) * 0.55
          : (v === 'play_bark'
            ? Math.max(ballistic(0.20, 0.30, 0.50), ballistic(0.64, 0.74, 0.96), ballistic(1.12, 1.24, 1.50)) * 1.1
            : Math.max(ballistic(0.26, 0.36, 0.58), ballistic(0.90, 1.00, 1.30)));
        pose.ik.FL = { dz: 0.05 * alert + 0.05 * hop + 0.10 * bowAmt, dy: 0.042 * hop, wristPitch: 18 * hop, pawPitch: 12 * hop, roll: -2 * alert, weight: 1.0, useSpineFK: true };
        pose.ik.FR = { dz: 0.05 * alert + 0.05 * hop + 0.10 * bowAmt, dy: 0.042 * hop, wristPitch: 18 * hop, pawPitch: 12 * hop, roll:  2 * alert, weight: 1.0, useSpineFK: true };
        pose.ik.HL = { dz: -0.02 * alert, dy: 0.0, wristPitch: 0, pawPitch: 0, weight: 1.0, useSpineFK: true };
        pose.ik.HR = { dz: -0.02 * alert, dy: 0.0, wristPitch: 0, pawPitch: 0, weight: 1.0, useSpineFK: true };

        const earRecoil = Math.max(ballistic(0.34, 0.46, 0.74), ballistic(0.98, 1.10, 1.44));
        for (const side of ['L', 'R']) {
          const s = side === 'L' ? 1 : -1;
          addRot(pose, `Ear_${side}0`, (-12 * b - 5 * alert + 8 * earRecoil), s * 10 * alert, s * (16 * b + 7 * alert - 5 * earRecoil));
          addRot(pose, `Ear_${side}1`, 4 * earRecoil, 0, s * (7 * b - 6 * earRecoil));
        }
        addPos(pose, 'Brow_L', 0, 0.014 * b, 0);
        addPos(pose, 'Brow_R', 0, 0.014 * b, 0);

        setMorph(pose, 'mouth_O', clamp(bJaw * 0.85, 0, 1));
        setMorph(pose, 'mouth_A', clamp(bJaw * 0.95, 0, 1));
        setMorph(pose, 'wide_eyes', clamp(b * 0.65, 0, 1));
        if (v === 'play_bark') setMorph(pose, 'mouth_smile', 0.75 * alert);
        addRot(pose, 'Jaw', Math.min(40, 36 * bJaw), 0, 0);
        addRot(pose, 'Tongue0', -6 * Math.min(1, bJaw), 0, 0);
        addRot(pose, 'Tongue1', 14 * Math.min(1, bJaw), 0, 0);
        addRot(pose, 'Flew_L', -8 * Math.min(1, bJaw), 0, 10 * Math.min(1, bJaw));
        addRot(pose, 'Flew_R', -8 * Math.min(1, bJaw), 0, -10 * Math.min(1, bJaw));

        const wag = Math.sin(t * (v === 'play_bark' ? 20 : 15)) * (v === 'play_bark' ? 24 : 18) * alert;
        addRot(pose, 'Tail0', 30 * alert + 12 * Math.min(1, b), wag, 0);
        addRot(pose, 'Tail1', 14 * alert + 6 * Math.min(1, b), wag * 0.85, 0);
        addRot(pose, 'Tail2', 8 * alert, wag * 0.70, 0);
        return pose;
      },
    },

    // ================= 6 NEW CANINE ACTIONS =================
    stretch: {
      category: 'emote', label: 'Big Stretch', duration: 4.80, loop: false,
      variants: [
        { id: 'morning', label: 'Full Morning Stretch' },
        { id: 'front_deep', label: 'Deep Front Stretch' },
      ],
      evaluate(t, opts = {}) {
        const pose = emptyPose();
        applyStandBase(pose, 1.0, t);
        const v = resolveVariant(ACTIONS.stretch, opts.variant);
        const p1 = v === 'front_deep'
          ? rampHoldRelease(t, 0.18, 0.95, 3.60, 4.55)
          : rampHoldRelease(t, 0.15, 0.85, 2.05, 2.65);
        const p2 = v === 'front_deep'
          ? 0
          : rampHoldRelease(t, 2.55, 3.10, 4.00, 4.60);
        const yawn = v === 'front_deep' ? bell(t, 1.25, 2.85) : bell(t, 0.95, 2.10);

        // Phase 1: Classic downward-dog front stretch (front paws slide far forward, elbows low, rump high, gentle hollow back!)
        // Phase 2: Proud chest-up cobra stretch + graceful straight rearward right-hind-leg extension!
        addPos(pose, 'Root', 0, -0.055 * p1 - 0.025 * p2, 0);
        addRot(pose, 'Hips', 18 * p1 - 6 * p2, 0, 0);
        addRot(pose, 'Spine0', 10 * p1 - 4 * p2, 0, 0);
        addRot(pose, 'Spine1', 8 * p1 - 5 * p2, 0, 0);
        addRot(pose, 'Chest', 4 * p1 - 10 * p2, 0, 0);
        addRot(pose, 'Shoulder_L', -24 * p1 + 6 * p2, 0, 0);
        addRot(pose, 'Shoulder_R', -24 * p1 + 6 * p2, 0, 0);
        addRot(pose, 'Neck0', -28 * p1 - 12 * p2, 0, 0);
        addRot(pose, 'Neck1', -10 * p1 - 6 * p2, 0, 0);
        addRot(pose, 'Head', (-12 - 6 * yawn) * p1 - 6 * p2, 0, 4 * p1);

        const sWrist = p1 > 0.02 ? lerp(-10, -82, p1) : undefined;
        pose.ik.FL = { dz: 0.44 * p1 + 0.04 * p2, dy: 0.0, absWristAngle: sWrist, wristPitch: 0, pawPitch: 0, roll: 3 * p1, weight: 1.0, useSpineFK: true };
        pose.ik.FR = { dz: 0.44 * p1 + 0.04 * p2, dy: 0.0, absWristAngle: sWrist, wristPitch: 0, pawPitch: 0, roll: -3 * p1, weight: 1.0, useSpineFK: true };
        pose.ik.HL = { dz: -0.04 * p1 + 0.02 * p2, dy: 0.0, wristPitch: 5 * p1, pawPitch: 0, weight: 1.0, useSpineFK: true };
        pose.ik.HR = {
          dz: -0.04 * p1 - 0.44 * p2,
          dy: 0.14 * p2,
          absWristAngle: p2 > 0.05 ? lerp(-12, 56, p2) : undefined,
          wristPitch: 5 * p1,
          pawPitch: 74 * p2,
          weight: 1.0, useSpineFK: true,
        };

        for (const side of ['L', 'R']) {
          const s = side === 'L' ? 1 : -1;
          addRot(pose, `Ear_${side}0`, (10 * p1 - 4 * p2), 0, s * (6 * p1 + 8 * p2));
        }
        addRot(pose, 'Tail0', 38 * p1 + 18 * p2, Math.sin(t * 3.5) * 8 * (p1 + p2), 0);
        addRot(pose, 'Tail1', 16 * p1 + 10 * p2, 0, 0);
        addRot(pose, 'Tail2', 10 * p1 + 6 * p2, 0, 0);

        if (yawn > 0.01) {
          addRot(pose, 'Jaw', 26 * yawn, 0, 0);
          addRot(pose, 'Tongue0', -4 * yawn, 0, 0);
          addRot(pose, 'Tongue1', 18 * yawn, 0, 0);
          setMorph(pose, 'sleepy_eyes', 0.85 * yawn);
          setMorph(pose, 'mouth_yawn', 0.72 * yawn);
        } else {
          setMorph(pose, 'happy_eyes', 0.45 * p2);
          setMorph(pose, 'mouth_smile', 0.55 * (p1 + p2));
        }
        return pose;
      },
    },

    howl: {
      category: 'emote', label: 'Howl', duration: 4.20, loop: false,
      variants: [
        { id: 'classic', label: 'Skyward Howl' },
        { id: 'double_awoo', label: 'Double Awoo' },
      ],
      evaluate(t, opts = {}) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const v = resolveVariant(ACTIONS.howl, opts.variant);
        const inhale = bell(t, 0.08, 0.62);
        const howlEnv = v === 'double_awoo'
          ? Math.max(rampHoldRelease(t, 0.52, 0.90, 1.75, 2.08), rampHoldRelease(t, 2.15, 2.52, 3.45, 3.98))
          : rampHoldRelease(t, 0.52, 1.05, 3.25, 3.98);
        const vib = Math.sin(t * 14.0) * 1.5 * howlEnv;

        // Seated skyward Maremma howl: brief breath dip -> muzzle pointed skyward, ears swept softly back, rounded "O" mouth!
        addRot(pose, 'Chest', (6 * inhale - 9 * howlEnv + vib * 0.4), 0, 0);
        addRot(pose, 'Neck0', (10 * inhale - 22 * howlEnv), 0, 0);
        addRot(pose, 'Neck1', (5 * inhale - 16 * howlEnv), 0, 0);
        addRot(pose, 'Head', (10 * inhale - 28 * howlEnv + vib * 0.5), 0, Math.sin(t * 2.2) * 3 * howlEnv);

        for (const side of ['L', 'R']) {
          const s = side === 'L' ? 1 : -1;
          addRot(pose, `Ear_${side}0`, 16 * howlEnv, 0, s * 6 * howlEnv);
          addRot(pose, `Ear_${side}1`, 8 * howlEnv, 0, s * 4 * howlEnv);
        }

        addRot(pose, 'Jaw', (19 + vib) * howlEnv, 0, 0);
        addRot(pose, 'Tongue0', 4 * howlEnv, 0, 0);
        addRot(pose, 'Flew_L', 5 * howlEnv, 0, -4 * howlEnv);
        addRot(pose, 'Flew_R', 5 * howlEnv, 0, 4 * howlEnv);
        setMorph(pose, 'mouth_O', 1.0 * howlEnv);
        setMorph(pose, 'sleepy_eyes', 0.82 * howlEnv);
        addRot(pose, 'Tail0', 8 * howlEnv, Math.sin(t * 3.0) * 6 * howlEnv, 0);
        return pose;
      },
    },

    dig: {
      category: 'emote', label: 'Dig', duration: 3.40, loop: false,
      variants: [
        { id: 'frantic', label: 'Rapid Dig' },
        { id: 'careful', label: 'Curious Paw Dig' },
      ],
      evaluate(t, opts = {}) {
        const pose = emptyPose();
        applyStandBase(pose, 1.0, t);
        const v = resolveVariant(ACTIONS.dig, opts.variant);
        const k = rampHoldRelease(t, 0.12, 0.45, 2.85, 3.28);
        const digEnv = rampHoldRelease(t, 0.38, 0.58, 2.75, 2.98);
        const freq = v === 'careful' ? 2.6 : 4.6;
        const phL = (t * freq) % 1;
        const phR = (t * freq + 0.5) % 1;

        const digPaw = (ph, sideSign) => {
          // Circular dirt-scraping stroke: forward reach (0..0.35) -> ground scrape back (0.35..0.70) -> lift return (0.70..1.0)!
          const ang = ph * TAU;
          const dz = (0.08 + Math.cos(ang) * 0.16) * digEnv + 0.04 * k;
          const dy = Math.max(0.0, (0.065 - Math.sin(ang) * 0.065) * digEnv);
          const scrapeFlex = Math.max(0, Math.sin(ang));
          const wristPitch = (14 + scrapeFlex * 42) * digEnv;
          const pawPitch = (10 + scrapeFlex * 24) * digEnv;
          return { dx: sideSign * 0.015 * k, dz, dy, wristPitch, pawPitch, roll: sideSign * 4 * k, weight: 1.0, useSpineFK: true, lockWorldX: true };
        };

        const bodyBounce = Math.sin(t * freq * TAU) * 0.010 * digEnv;
        const chestRoll = Math.sin(t * freq * TAU) * 4.5 * digEnv;
        addPos(pose, 'Root', 0, -0.095 * k + bodyBounce, 0);
        addRot(pose, 'Hips', 10 * k, 0, -chestRoll * 0.4);
        addRot(pose, 'Spine0', 6 * k, 0, 0);
        addRot(pose, 'Spine1', 6 * k, 0, 0);
        addRot(pose, 'Chest', 14 * k, 0, chestRoll);
        addRot(pose, 'Shoulder_L', (-12 + Math.cos(phL * TAU) * 14 * digEnv) * k, 0, 0);
        addRot(pose, 'Shoulder_R', (-12 + Math.cos(phR * TAU) * 14 * digEnv) * k, 0, 0);
        addRot(pose, 'Neck0', 34 * k, 0, -chestRoll * 0.5);
        addRot(pose, 'Neck1', 12 * k, 0, 0);
        addRot(pose, 'Head', (-18 + Math.sin(t * freq * TAU * 2) * 3 * digEnv) * k, 0, 0);

        pose.ik.FL = digPaw(phL, 1);
        pose.ik.FR = digPaw(phR, -1);
        pose.ik.HL = { dx: 0.0, dz: -0.02 * k, dy: 0.0, wristPitch: 0, pawPitch: 0, weight: 1.0, useSpineFK: true, lockWorldX: true };
        pose.ik.HR = { dx: 0.0, dz: -0.02 * k, dy: 0.0, wristPitch: 0, pawPitch: 0, weight: 1.0, useSpineFK: true, lockWorldX: true };

        const earFlop = Math.abs(Math.sin(t * freq * TAU)) * 12 * digEnv;
        addRot(pose, 'Ear_L0', 8 * k, 0, (6 + earFlop) * k);
        addRot(pose, 'Ear_R0', 8 * k, 0, -(6 + earFlop) * k);
        const wag = Math.sin(t * 14) * 20 * k;
        addRot(pose, 'Tail0', 30 * k, wag, 0);
        addRot(pose, 'Tail1', 14 * k, wag * 0.85, 0);
        addRot(pose, 'Tail2', 8 * k, wag * 0.7, 0);
        setMorph(pose, 'mouth_smile', 0.65 * k);
        pose.pant = 0.55 * k;
        return pose;
      },
    },

    roll_over: {
      category: 'emote', label: 'Belly Rub', duration: 5.40, loop: false, holdRange: [1.65, 3.85],
      variants: [
        { id: 'belly_kick', label: 'Happy Belly Kick' },
        { id: 'lazy_roll', label: 'Lazy Back Lounge' },
      ],
      evaluate(t, opts = {}) {
        const sitPose = emptyPose();
        applySitBase(sitPose, 1.0, t);
        const v = resolveVariant(ACTIONS.roll_over, opts.variant);
        const k = rampHoldRelease(t, 0.20, 1.45, 4.00, 5.15);
        if (k <= 0.001) return sitPose;

        const wiggle = v === 'belly_kick' ? Math.sin(t * 7.5) : Math.sin(t * 2.4) * 0.35;
        const kickL = v === 'belly_kick' ? Math.sin(t * 9.0) : Math.sin(t * 2.2) * 0.25;
        const kickR = v === 'belly_kick' ? Math.sin(t * 9.0 + 1.8) : Math.sin(t * 2.2 + 1.4) * 0.25;

        // Clean independent Belly-Up pose: dorsal back, shoulders & back of skull rest FLUSH ON Y = 0 (ZERO floating!)
        // Mid-roll arc lifts hips smoothly during transition so hind paws & ears NEVER dip underground!
        const backPose = emptyPose();
        const rollLift = Math.sin(k * Math.PI) * 0.27;
        addPos(backPose, 'Root', 0, -0.692, 0);
        addRot(backPose, 'Hips', -3, 0, 175 + wiggle * 3);
        addRot(backPose, 'Spine0', 1, 0, wiggle * 1.5);
        addRot(backPose, 'Spine1', 2, 0, wiggle * 1.5);
        addRot(backPose, 'Chest', 3 + wiggle * 1.5, 0, wiggle * 1.5);
        addRot(backPose, 'Shoulder_L', 6, 0, 0);
        addRot(backPose, 'Shoulder_R', 6, 0, 0);
        addRot(backPose, 'Neck0', 44, wiggle * 4, 4);
        addRot(backPose, 'Neck1', 18, 0, 2);
        addRot(backPose, 'Head', 28, wiggle * 6, 8 + wiggle * 2);

        // Front paws folded softly & naturally over chest paddling gently (ZERO shoulder/armpit stretch!)
        addRot(backPose, 'UpperArm_L', -16 + kickL * 10, 0, 8);
        addRot(backPose, 'ForeArm_L',   46 + kickL * 12, 0, 0);
        addRot(backPose, 'Wrist_L',     40 + kickL * 8, 0, 0);
        addRot(backPose, 'Paw_L',       24, 0, 0);

        addRot(backPose, 'UpperArm_R', -16 + kickR * 10, 0, -8);
        addRot(backPose, 'ForeArm_R',   46 + kickR * 12, 0, 0);
        addRot(backPose, 'Wrist_R',     40 + kickR * 8, 0, 0);
        addRot(backPose, 'Paw_R',       24, 0, 0);

        // Hind legs relaxed WIDE OPEN in the air kicking gently (L = +rz outward, R = -rz outward -> ZERO crossing!)
        addRot(backPose, 'Thigh_L', -24 + kickR * 14, -10, 26);
        addRot(backPose, 'Shin_L',   58 - kickR * 12, 0, 0);
        addRot(backPose, 'Hock_L',  -36 + kickR * 8, 0, 0);
        addRot(backPose, 'HindPaw_L', 18, 0, 0);

        addRot(backPose, 'Thigh_R', -24 + kickL * 14, 10, -26);
        addRot(backPose, 'Shin_R',   58 - kickL * 12, 0, 0);
        addRot(backPose, 'Hock_R',  -36 + kickL * 8, 0, 0);
        addRot(backPose, 'HindPaw_R', 18, 0, 0);

        // Ears drape naturally flat along his cheeks/grass (strictly above Y = 0 across full wiggle!); tail wags cleanly above grass!
        addRot(backPose, 'Ear_L0', -10, 0, 12);
        addRot(backPose, 'Ear_R0', -10, 0, -12);
        addRot(backPose, 'Tail0', 30, Math.sin(t * 8) * 14, 0);
        addRot(backPose, 'Tail1', 14, Math.sin(t * 8) * 10, 0);
        addRot(backPose, 'Tail2', 8, 0, 0);

        addRot(backPose, 'Jaw', 18, 0, 0);
        addRot(backPose, 'Tongue0', -4, 0, 0);
        addRot(backPose, 'Tongue1', 14, 0, 0);
        setMorph(backPose, 'happy_eyes', 1.0);
        setMorph(backPose, 'mouth_smile', 0.95);
        setMorph(backPose, 'blush', 0.90);

        return makeIKBlendPose(sitPose, backPose, k, rollLift);
      },
    },

    head_tilt: {
      category: 'emote', label: 'Head Tilt', duration: 3.60, loop: false,
      variants: [
        { id: 'left_right', label: 'Left & Right Tilt' },
        { id: 'double_left', label: 'Deep Curious Tilt' },
      ],
      evaluate(t, opts = {}) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const v = resolveVariant(ACTIONS.head_tilt, opts.variant);
        let tilt = 0, env = 0;
        if (v === 'double_left') {
          const t1 = rampHoldRelease(t, 0.14, 0.45, 1.45, 1.75);
          const t2 = rampHoldRelease(t, 1.85, 2.15, 3.10, 3.45);
          tilt = -(t1 * 0.78 + t2 * 1.10);
          env = Math.max(t1, t2);
        } else {
          const tL = rampHoldRelease(t, 0.14, 0.48, 1.55, 1.85);
          const tR = rampHoldRelease(t, 1.82, 2.15, 3.12, 3.48);
          tilt = -tL + tR * 0.95;
          env = Math.max(tL, tR);
        }

        addRot(pose, 'Chest', -3 * env, -tilt * 4, tilt * 4);
        addRot(pose, 'Neck0', -2 * env, -tilt * 5, tilt * 9);
        addRot(pose, 'Head', -4 * env, -tilt * 7, tilt * 24);
        addRot(pose, 'Eye_L', 0, tilt * 6, 0);
        addRot(pose, 'Eye_R', 0, tilt * 6, 0);
        addPos(pose, 'Brow_L', 0, 0.014 * env, 0);
        addPos(pose, 'Brow_R', 0, 0.014 * env, 0);

        const perkL = Math.max(0, -tilt);
        const perkR = Math.max(0, tilt);
        addRot(pose, 'Ear_L0', -10 * perkL + 4 * perkR, 10 * perkL, 22 * perkL + 4 * perkR);
        addRot(pose, 'Ear_L1', 0, 0, 8 * perkL);
        addRot(pose, 'Ear_R0', -10 * perkR + 4 * perkL, -10 * perkR, -22 * perkR - 4 * perkL);
        addRot(pose, 'Ear_R1', 0, 0, -8 * perkR);

        setMorph(pose, 'wide_eyes', 0.65 * env);
        setMorph(pose, 'mouth_smile', 0.35 * env);
        addRot(pose, 'Tail0', 8 * env, Math.sin(t * 6) * 10 * env, 0);
        return pose;
      },
    },

    tail_chase: {
      category: 'emote', label: 'Tail Chase', duration: 3.40, loop: false,
      variants: [
        { id: 'clockwise', label: 'Spin Chase' },
        { id: 'both_ways', label: 'Switch Directions' },
      ],
      evaluate(t, opts = {}) {
        const v = resolveVariant(ACTIONS.tail_chase, opts.variant);
        const k = rampHoldRelease(t, 0.08, 0.32, 2.95, 3.28);
        let spinYaw = 0;
        if (v === 'both_ways') {
          const pA = smooth(clamp((t - 0.14) / 1.30, 0, 1));
          const pB = smooth(clamp((t - 1.78) / 1.30, 0, 1));
          spinYaw = pA * 360 - pB * 360;
        } else {
          spinYaw = smooth(clamp((t - 0.12) / 2.95, 0, 1)) * 540;
        }
        const curveEnv = v === 'both_ways'
          ? (rampHoldRelease(t, 0.10, 0.34, 1.38, 1.62) - rampHoldRelease(t, 1.68, 1.92, 2.95, 3.22))
          : k;

        const standPose = emptyPose();
        applyStandBase(standPose, 1.0, t);
        if (k <= 0.001) return standPose;

        const chasePose = emptyPose();
        applyCanineGait(chasePose, 1.0, t / 0.36, 0, 'trot');
        chasePose.yaw = spinYaw;

        // Playful C-curved spine looking eagerly back toward his wagging tail (clean IK blend -> ZERO paw dip!)
        addRot(chasePose, 'Spine0', 0, 14 * curveEnv, 0);
        addRot(chasePose, 'Spine1', 0, 16 * curveEnv, 0);
        addRot(chasePose, 'Chest', 2 * Math.abs(curveEnv), 18 * curveEnv, 0);
        addRot(chasePose, 'Neck0', 4 * Math.abs(curveEnv), 22 * curveEnv, 0);
        addRot(chasePose, 'Neck1', 2 * Math.abs(curveEnv), 14 * curveEnv, 0);
        addRot(chasePose, 'Head', 4 * Math.abs(curveEnv), 22 * curveEnv, -8 * curveEnv);

        const wag = Math.sin(t * 20) * 18;
        addRot(chasePose, 'Tail0', 22, 18 * curveEnv + wag, 0);
        addRot(chasePose, 'Tail1', 12, 14 * curveEnv + wag * 0.9, 0);
        addRot(chasePose, 'Tail2', 8, 10 * curveEnv + wag * 0.75, 0);
        setMorph(chasePose, 'happy_eyes', 0.95);
        setMorph(chasePose, 'mouth_smile', 0.95);
        chasePose.pant = 0.85;

        const out = blendPoses(standPose, chasePose, k);
        out.yaw = spinYaw;
        return out;
      },
    },

    nod_yes: {
      category: 'emote', label: 'Nod Yes', duration: 2.00, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const k = rampHoldRelease(t, 0.06, 0.22, 1.65, 1.92);
        const nod = Math.sin(clamp((t - 0.10) / 1.55, 0, 1) * TAU * 2) * k;

        addRot(pose, 'Neck0', nod * 10, 0, 0);
        addRot(pose, 'Head', nod * 20, 0, 0);
        addRot(pose, 'Ear_L0', -nod * 10, 0, 12 * k + nod * 10);
        addRot(pose, 'Ear_R0', -nod * 10, 0, -12 * k - nod * 10);
        addPos(pose, 'Brow_L', 0, 0.010 * k, 0);
        addPos(pose, 'Brow_R', 0, 0.010 * k, 0);
        setMorph(pose, 'happy_eyes', 0.75 * k);
        setMorph(pose, 'mouth_smile', 0.85 * k);
        addRot(pose, 'Tail0', 0, Math.sin(t * 14) * 14 * k, 0);
        return pose;
      },
    },

    shake_no: {
      category: 'emote', label: 'Shake No', duration: 2.10, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const k = rampHoldRelease(t, 0.08, 0.24, 1.75, 2.02);
        const shake = Math.sin(clamp((t - 0.10) / 1.65, 0, 1) * TAU * 2.5) * k;

        addRot(pose, 'Neck0', 4 * k, shake * 10, 0);
        addRot(pose, 'Head', 4 * k, shake * 26, -shake * 6);
        addRot(pose, 'Brow_L', 0, 0, -12 * k);
        addRot(pose, 'Brow_R', 0, 0, 12 * k);
        addRot(pose, 'Ear_L0', 0, 0, Math.max(0, 4 * k + shake * 12));
        addRot(pose, 'Ear_R0', 0, 0, Math.min(0, -4 * k + shake * 12));
        setMorph(pose, 'mouth_sad', 0.45 * k);
        return pose;
      },
    },

    surprised: {
      category: 'emote', label: 'Surprised', duration: 2.40, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const pop = bell(t, 0.06, 0.58);
        const hold = rampHoldRelease(t, 0.06, 0.24, 1.85, 2.30);

        // Authentic grounded big-dog alert recoil (NO upright rearing, NO vertical rabbit-horn ears!)
        addPos(pose, 'Root', 0, pop * 0.015, -hold * 0.04);
        addRot(pose, 'Chest', -10 * hold, 0, 0);
        addRot(pose, 'Head', -9 * hold, 0, 6 * hold);
        addPos(pose, 'Brow_L', 0, 0.020 * hold, 0);
        addPos(pose, 'Brow_R', 0, 0.020 * hold, 0);

        // Tiny startled 5cm front-paw flinch-back via IK; hind feet stay locked flat on floor!
        pose.ik.FL = { dz: 0.07 - 0.04 * hold, dy: 0.05 * pop, wristPitch: 18 * pop, pawPitch: 10 * pop, roll: -1.5, weight: 1.0, useSpineFK: true };
        pose.ik.FR = { dz: 0.07 - 0.04 * hold, dy: 0.05 * pop, wristPitch: 18 * pop, pawPitch: 10 * pop, roll: 1.5, weight: 1.0, useSpineFK: true };

        for (const side of ['L', 'R']) {
          const s = side === 'L' ? 1 : -1;
          addRot(pose, `Ear_${side}0`, -10 * hold, s * 8 * hold, s * (15 + pop * 6) * hold);
          addRot(pose, `Ear_${side}1`, 0, 0, s * 6 * hold);
        }
        addRot(pose, 'Jaw', 14 * hold, 0, 0);
        addRot(pose, 'Flew_L', -6 * hold, 0, 10 * hold);
        addRot(pose, 'Flew_R', -6 * hold, 0, -10 * hold);
        setMorph(pose, 'wide_eyes', 1.0 * hold);
        setMorph(pose, 'mouth_surprised', 1.0 * hold);
        return pose;
      },
    },

    love: {
      category: 'emote', label: 'Love', duration: 3.40, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const k = rampHoldRelease(t, 0.14, 0.56, 2.80, 3.28);
        const sway = Math.sin(t * 3.4) * k;

        // Heartwarming big-dog affectionate lean-in, sweet head tilt, soft happy ears back, and ONE polite chest-height paw!
        addRot(pose, 'Chest', 4 * k, sway * 5, sway * 5);
        addRot(pose, 'Head', -4 * k, sway * 6, (15 + sway * 5) * k);

        pose.ik.FL = {
          dz: lerp(0.07, 0.28, k),
          dy: 0.19 * k,
          wristPitch: 46 * k,
          pawPitch: 24 * k,
          roll: lerp(-1.5, 4 + sway * 4, k),
          weight: 1.0, useSpineFK: true,
        };
        for (const side of ['L', 'R']) {
          const s = side === 'L' ? 1 : -1;
          addRot(pose, `Ear_${side}0`, 8 * k, 0, s * (6 + sway * 4) * k);
        }
        addRot(pose, 'Jaw', 14 * k, 0, 0);
        addRot(pose, 'Tongue0', -3 * k, 0, 0);
        addRot(pose, 'Tongue1', 10 * k, 0, 0);
        const wag = Math.sin(t * 14) * 20 * k;
        addRot(pose, 'Tail0', 14 * k, wag, 0);
        addRot(pose, 'Tail1', 10 * k, wag * 0.9, 0);
        addRot(pose, 'Tail2', 6 * k, wag * 0.8, 0);

        setMorph(pose, 'happy_eyes', 1.0 * k);
        setMorph(pose, 'mouth_smile', 0.95 * k);
        setMorph(pose, 'blush', 1.0 * k);
        return pose;
      },
    },

    proud: {
      category: 'emote', label: 'Proud', duration: 3.20, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        applySitBase(pose, 1.0, t);
        const k = rampHoldRelease(t, 0.14, 0.56, 2.65, 3.10);
        const breath = Math.sin(t * 3.2) * k;

        // Noble Maremma guardian posture: chest puffed proudly upright, dignified slightly-lifted gaze (NOT ceiling stare!)
        addPos(pose, 'Root', 0, 0.020 * k, 0);
        addRot(pose, 'Spine0', -3 * k, 0, 0);
        addRot(pose, 'Chest', (-10 - breath * 2.2) * k, 0, 0);
        addRot(pose, 'Neck0', -5 * k, 0, 0);
        addRot(pose, 'Head', -6 * k, 6 * k, -4 * k);

        for (const side of ['L', 'R']) {
          const s = side === 'L' ? 1 : -1;
          addRot(pose, `Ear_${side}0`, -8 * k, 0, s * 16 * k);
        }
        addPos(pose, 'Brow_L', 0, 0.010 * k, 0);
        addPos(pose, 'Brow_R', 0, 0.010 * k, 0);

        setMorph(pose, 'happy_eyes', 0.92 * k);
        setMorph(pose, 'mouth_smile', 0.78 * k);
        setMorph(pose, 'blush', 0.45 * k);
        addRot(pose, 'Tail0', 16 * k, Math.sin(t * 5.2) * 14 * k, 0);
        return pose;
      },
    },

    peekaboo: {
      category: 'emote', label: 'Peekaboo', duration: 3.60, loop: false,
      evaluate(t) {
        const pose = emptyPose();
        // PHOTO-MATCHED SHY PAW-OVER-NOSE PEEKABOO (matching peekaboo.jpg — ZERO chest-fur crumple!):
        //   Phase 1 (hide): Clean grounded sit with head dipped shyly forward & Left Front Paw lifted UP
        //     curving gently right across the bridge of his snout/eyes with closed eyes!
        //   Phase 2 (pop):  Spring cheerfully up into a happy perked-ear greet with wide smile & wagging tail!
        applySitBase(pose, 1.0, t);
        const hide = rampHoldRelease(t, 0.10, 0.52, 1.55, 1.88);
        const pop = rampHoldRelease(t, 1.76, 2.02, 2.95, 3.45);
        const popBounce = bell(t, 1.76, 2.30);

        addPos(pose, 'Root', 0, popBounce * 0.028, 0);
        addRot(pose, 'Chest', 12 * hide - 7 * pop, -4 * hide, -4 * hide);
        addRot(pose, 'Neck0', 42 * hide - 6 * pop, -4 * hide, -4 * hide);
        addRot(pose, 'Neck1', 16 * hide - 3 * pop, 0, 0);
        addRot(pose, 'Head', 12 * hide - 4 * pop, -8 * hide, -10 * hide + Math.sin(t * 7) * 6 * pop);

        // Hide: FR stays planted cleanly on Y = 0; FL lifts smoothly UP & OVER the snout bridge (zero fur crumple!)
        // Pop: joyful seated double-paw cheer bounce!
        if (hide > 0.01) {
          pose.ik.FL = {
            dx: -0.06 * hide,
            dz: lerp(0.045, 0.16, hide),
            dy: 0.70 * hide,
            absWristAngle: lerp(-10, -108, hide),
            pawPitch: 24 * hide,
            roll: lerp(-1.5, -18, hide),
            yaw: -14 * hide,
            weight: 1.0, useSpineFK: true, lockWorldX: true,
          };
        } else if (pop > 0.01) {
          pose.ik.FL = { dz: lerp(0.045, 0.22, popBounce), dy: 0.26 * popBounce, wristPitch: 42 * popBounce, pawPitch: 20 * popBounce, roll: 6 * popBounce, weight: 1.0, useSpineFK: true };
          pose.ik.FR = { dz: lerp(0.045, 0.22, popBounce), dy: 0.26 * popBounce, wristPitch: 42 * popBounce, pawPitch: 20 * popBounce, roll: -6 * popBounce, weight: 1.0, useSpineFK: true };
        }

        for (const side of ['L', 'R']) {
          const s = side === 'L' ? 1 : -1;
          addRot(pose, `Ear_${side}0`, (6 * hide - 14 * pop), 0, s * (6 * hide + 24 * pop));
          addRot(pose, `Ear_${side}1`, 0, 0, s * 10 * pop);
        }

        if (hide > 0.2) {
          setMorph(pose, 'blink_L', hide);
          setMorph(pose, 'blink_R', hide);
        }
        if (pop > 0.05) {
          addRot(pose, 'Jaw', (22 * popBounce + 14 * pop) * 0.75, 0, 0);
          addRot(pose, 'Tongue0', -3 * pop, 0, 0);
          addRot(pose, 'Tongue1', 10 * pop, 0, 0);
          addRot(pose, 'Flew_L', -10 * popBounce, 0, 14 * popBounce);
          addRot(pose, 'Flew_R', -10 * popBounce, 0, -14 * popBounce);
          setMorph(pose, 'wide_eyes', popBounce * 0.9);
          setMorph(pose, 'happy_eyes', clamp((pop - popBounce * 0.6), 0, 1) * 0.95);
          setMorph(pose, 'mouth_A', popBounce * 0.65);
          setMorph(pose, 'mouth_smile', pop * 0.95);
          setMorph(pose, 'blush', pop * 0.95);
        }
        const wag = Math.sin(t * 16) * 24 * pop;
        addRot(pose, 'Tail0', 22 * pop, wag, 0);
        addRot(pose, 'Tail1', 10 * pop, wag * 0.85, 0);
        return pose;
      },
    },
  };

  /* Blend two pose objects smoothly by factor t in [0..1] (including IK targets!) */
  function blendPoses(a, b, t) {
    const u = smooth(t);
    if (u <= 0) return a;
    if (u >= 1) return b;
    const out = emptyPose();
    out.yaw = lerp(a.yaw, b.yaw, u);
    out.pencil = lerp(a.pencil, b.pencil, u);
    out.shadowScale = lerp(a.shadowScale, b.shadowScale, u);
    out.pant = lerp(a.pant || 0, b.pant || 0, u);
    out.groundSpeed = lerp(a.groundSpeed || 0, b.groundSpeed || 0, u);

    const rotKeys = new Set([...Object.keys(a.rot), ...Object.keys(b.rot)]);
    for (const k of rotKeys) {
      const ra = a.rot[k] || [0, 0, 0];
      const rb = b.rot[k] || [0, 0, 0];
      out.rot[k] = [lerp(ra[0], rb[0], u), lerp(ra[1], rb[1], u), lerp(ra[2], rb[2], u)];
    }
    const posKeys = new Set([...Object.keys(a.pos), ...Object.keys(b.pos)]);
    for (const k of posKeys) {
      const pa = a.pos[k] || [0, 0, 0];
      const pb = b.pos[k] || [0, 0, 0];
      out.pos[k] = [lerp(pa[0], pb[0], u), lerp(pa[1], pb[1], u), lerp(pa[2], pb[2], u)];
    }
    const mKeys = new Set([...Object.keys(a.morph), ...Object.keys(b.morph)]);
    for (const k of mKeys) {
      out.morph[k] = lerp(a.morph[k] || 0, b.morph[k] || 0, u);
    }

    if (a.ik || b.ik) {
      out.ik = {};
      for (const k of ['FL', 'FR', 'HL', 'HR']) {
        const ia = a.ik && a.ik[k];
        const ib = b.ik && b.ik[k];
        if (ia && ib) {
          const blended = {
            dx: lerp(ia.dx || 0, ib.dx || 0, u),
            dz: lerp(ia.dz || 0, ib.dz || 0, u),
            dy: lerp(ia.dy || 0, ib.dy || 0, u),
            wristPitch: lerp(ia.wristPitch || 0, ib.wristPitch || 0, u),
            pawPitch: lerp(ia.pawPitch || 0, ib.pawPitch || 0, u),
            roll: lerp(ia.roll || 0, ib.roll || 0, u),
            yaw: lerp(ia.yaw || 0, ib.yaw || 0, u),
            weight: lerp(ia.weight != null ? ia.weight : 1, ib.weight != null ? ib.weight : 1, u),
            useSpineFK: !!(ia.useSpineFK || ib.useSpineFK),
            lockWorldX: !!(ia.lockWorldX && ib.lockWorldX),
            yieldToGesture: !!(ia.yieldToGesture && ib.yieldToGesture),
          };
          if (ia.absWristAngle != null || ib.absWristAngle != null) {
            const defAng = (k[0] === 'H') ? -13 : 10;
            blended.absWristAngle = lerp(ia.absWristAngle != null ? ia.absWristAngle : defAng, ib.absWristAngle != null ? ib.absWristAngle : defAng, u);
          }
          out.ik[k] = blended;
        } else if (ia) {
          out.ik[k] = Object.assign({}, ia, { weight: (ia.weight != null ? ia.weight : 1) * (1 - u) });
        } else if (ib) {
          out.ik[k] = Object.assign({}, ib, { weight: (ib.weight != null ? ib.weight : 1) * u });
        }
      }
    }
    return out;
  }

  return { ACTIONS, resolveVariant, blendPoses, emptyPose, solveLegIK, applyPoseIK };
});
