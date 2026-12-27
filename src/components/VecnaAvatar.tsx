
import React, { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { Float } from "@react-three/drei";

export type VecnaMood =
  | "stalking"
  | "grabbing"
  | "cursing"
  | "enraged"
  | "banished";

const moods: VecnaMood[] = [
  "stalking", "grabbing", "cursing", "enraged", "banished"
];

const colors: Record<VecnaMood, string> = {
  stalking: "#991b1b",
  grabbing: "#ff1838",
  cursing: "#f59e0b",
  enraged: "#ff002e",
  banished: "#64748b",
};

function Vine({
  points,
  color = "#54121b",
  radius = 0.035,
}: {
  points: [number, number, number][];
  color?: string;
  radius?: number;
}) {
  const geometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(
      points.map(p => new THREE.Vector3(...p))
    );
    return new THREE.TubeGeometry(curve, 32, radius, 8, false);
  }, [points, radius]);

  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial
        color={color}
        roughness={0.65}
        metalness={0.1}
      />
    </mesh>
  );
}

function VecnaModel({ mood }: { mood: VecnaMood }) {
  const head = useRef<THREE.Group>(null!);
  const leftEye = useRef<THREE.Group>(null!);
  const rightEye = useRef<THREE.Group>(null!);
  const aura = useRef<THREE.MeshStandardMaterial>(null!);
  const attackUntil = useRef(0);

  const eyeColor =
    mood === "banished" ? "#64748b" :
    mood === "cursing" ? "#ffb000" :
    mood === "stalking" ? "#ff294d" : "#ffae00";

  useFrame((state, delta) => {
    const { pointer } = state;
    const attacking = performance.now() < attackUntil.current;

    if (head.current) {
      const targetX = -pointer.y * 0.22;
      const targetY = pointer.x * 0.42;

      head.current.rotation.x = THREE.MathUtils.damp(
        head.current.rotation.x,
        targetX,
        5,
        delta
      );

      head.current.rotation.y = THREE.MathUtils.damp(
        head.current.rotation.y,
        targetY,
        5,
        delta
      );

      head.current.position.z = THREE.MathUtils.damp(
        head.current.position.z,
        attacking ? 0.65 : 0,
        7,
        delta
      );

      head.current.rotation.z = THREE.MathUtils.damp(
        head.current.rotation.z,
        attacking ? 0.08 : 0,
        6,
        delta
      );
    }

    const eyeX = pointer.x * 0.035;
    const eyeY = -pointer.y * 0.025;

    if (leftEye.current) {
      leftEye.current.position.x = -0.43 + eyeX;
      leftEye.current.position.y = 0.24 + eyeY;
    }

    if (rightEye.current) {
      rightEye.current.position.x = 0.43 + eyeX;
      rightEye.current.position.y = 0.24 + eyeY;
    }

    if (aura.current) {
      aura.current.emissiveIntensity =
        mood === "banished" ? 0.05 :
        mood === "enraged" ? 2.5 :
        mood === "cursing" ? 1.8 :
        0.9 + Math.sin(state.clock.elapsedTime * 2) * 0.35;
    }
  });

  const vines = [
    [[-0.85, 0.65, 0.1], [-1.1, 1.15, 0], [-0.85, 1.65, 0.05]],
    [[0.85, 0.65, 0.1], [1.1, 1.15, 0], [0.85, 1.65, 0.05]],
    [[-0.55, 0.95, 0.3], [-0.7, 1.4, 0.15], [-0.4, 1.85, 0]],
    [[0.55, 0.95, 0.3], [0.7, 1.4, 0.15], [0.4, 1.85, 0]],
    [[-0.95, -0.8, 0.3], [-0.65, -0.55, 0.5], [-0.25, -0.9, 0.35]],
    [[0.95, -0.8, 0.3], [0.65, -0.55, 0.5], [0.25, -0.9, 0.35]],
  ] as [number, number, number][][];

  const handleAttack = () => {
    attackUntil.current = performance.now() + 550;
  };

  return (
    <group onClick={handleAttack}>
      {/* Shoulder and chest */}
      <mesh position={[0, -1.15, 0]}>
        <sphereGeometry args={[1.18, 48, 48]} />
        <meshStandardMaterial color="#241014" roughness={0.9} />
      </mesh>

      {/* Neck */}
      <mesh position={[0, -0.63, 0]}>
        <cylinderGeometry args={[0.36, 0.48, 0.85, 32]} />
        <meshStandardMaterial color="#48262a" roughness={0.9} />
      </mesh>

      {/* Shoulder vines */}
      {vines.slice(4).map((points, i) => (
        <Vine key={i} points={points} color="#831c2b" radius={0.055} />
      ))}

      {/* Head */}
      <group ref={head} position={[0, 0.35, 0]}>
        <mesh>
          <sphereGeometry args={[1, 64, 64]} />
          <meshStandardMaterial
            color="#694247"
            roughness={0.83}
            bumpScale={0.08}
          />
        </mesh>

        {/* Skull forehead ridges */}
        <Vine points={[[-0.65, 0.45, 0.48], [-0.5, 0.9, 0.38], [-0.2, 1.1, 0.3]]} color="#3c171e" radius={0.075} />
        <Vine points={[[0.65, 0.45, 0.48], [0.5, 0.9, 0.38], [0.2, 1.1, 0.3]]} color="#3c171e" radius={0.075} />
        <Vine points={[[0, 0.5, 0.85], [0, 0.85, 0.62], [0, 1.05, 0.3]]} color="#351219" radius={0.06} />

        {/* Organic head tendrils */}
        {vines.slice(0, 4).map((points, i) => (
          <Vine key={i} points={points} color="#791c29" radius={0.055} />
        ))}

        {/* Eye sockets */}
        {[-1, 1].map(side => (
          <mesh key={side} position={[side * 0.43, 0.24, 0.79]}>
            <sphereGeometry args={[0.23, 32, 32]} />
            <meshStandardMaterial color="#100407" roughness={1} />
          </mesh>
        ))}

        {/* Tracking eyes */}
        <group ref={leftEye} position={[-0.43, 0.24, 0.97]}>
          <mesh>
            <sphereGeometry args={[0.105, 32, 32]} />
            <meshStandardMaterial
              color={eyeColor}
              emissive={eyeColor}
              emissiveIntensity={2.8}
            />
          </mesh>
        </group>

        <group ref={rightEye} position={[0.43, 0.24, 0.97]}>
          <mesh>
            <sphereGeometry args={[0.105, 32, 32]} />
            <meshStandardMaterial
              color={eyeColor}
              emissive={eyeColor}
              emissiveIntensity={2.8}
            />
          </mesh>
        </group>

        {/* Nose bridge */}
        <mesh position={[0, -0.05, 0.9]}>
          <coneGeometry args={[0.15, 0.38, 6]} />
          <meshStandardMaterial color="#382025" />
        </mesh>

        {/* Scarred cheeks */}
        <Vine points={[[-0.8, -0.1, 0.55], [-0.58, -0.3, 0.8], [-0.35, -0.35, 0.88]]} color="#a43b43" radius={0.025} />
        <Vine points={[[0.8, -0.1, 0.55], [0.58, -0.3, 0.8], [0.35, -0.35, 0.88]]} color="#a43b43" radius={0.025} />

        {/* Mouth */}
        <mesh position={[0, -0.48, 0.79]}>
          <boxGeometry args={[0.47, 0.045, 0.045]} />
          <meshStandardMaterial color="#130407" />
        </mesh>

        {/* Lower jaw */}
        <mesh position={[0, -0.67, 0.65]} scale={[0.68, 0.24, 0.38]}>
          <sphereGeometry args={[0.48, 32, 32]} />
          <meshStandardMaterial color="#422328" roughness={0.9} />
        </mesh>
      </group>

      {/* Dark red aura */}
      <mesh position={[0, 0, -0.85]}>
        <sphereGeometry args={[1.65, 32, 32]} />
        <meshStandardMaterial
          ref={aura}
          color={colors[mood]}
          emissive={colors[mood]}
          emissiveIntensity={0.9}
          transparent
          opacity={0.13}
          side={THREE.BackSide}
        />
      </mesh>
    </group>
  );
}

export default function VecnaAvatar3D() {
  const [mood, setMood] = useState<VecnaMood>("stalking");

  return (
    <div className="vecna-container">
      <div className="vecna-stage">
        <Canvas
          camera={{ position: [0, 0.1, 5.5], fov: 38 }}
          gl={{ antialias: true, alpha: true }}
          dpr={[1, 2]}
        >
          <ambientLight intensity={0.75} />
          <directionalLight position={[3, 4, 5]} intensity={2.2} />
          <pointLight position={[-3, 1, 2]} color="#ff1838" intensity={15} />
          <pointLight position={[3, -1, 1]} color="#8b1628" intensity={8} />

          <Float
            speed={1.2}
            rotationIntensity={0.06}
            floatIntensity={0.12}
          >
            <VecnaModel mood={mood} />
          </Float>
        </Canvas>
      </div>

      <div className="vecna-info">
        <h2>VECNA</h2>
        <p>THE DARKNESS IS WATCHING</p>
        <div className="vecna-moods">
          {moods.map(m => (
            <button
              key={m}
              className={mood === m ? "active" : ""}
              onClick={() => setMood(m)}
              style={{ "--mood-color": colors[m] } as React.CSSProperties}
            >
              {m.toUpperCase()}
            </button>
          ))}
        </div>
        <span>MOVE YOUR CURSOR • CLICK THE CHARACTER</span>
      </div>
    </div>
  );
}
