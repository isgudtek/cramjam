import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Composition,
  Easing,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif';
const INK = '#1C1C1E';
const MUTED = '#6E6E73';
const BLUE = '#0071E3';
const ORANGE = '#FF8A00';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

const Backdrop: React.FC = () => {
  const frame = useCurrentFrame();
  const drift = Math.sin(frame / 90) * 40;
  return (
    <AbsoluteFill style={{ backgroundColor: '#F2F2F7', fontFamily: FONT }}>
      <div
        style={{
          position: 'absolute',
          width: 900,
          height: 900,
          borderRadius: '50%',
          left: -260 + drift,
          top: -380,
          background: 'radial-gradient(circle, rgba(0,113,227,0.16) 0%, rgba(0,113,227,0) 68%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: 820,
          height: 820,
          borderRadius: '50%',
          right: -240 - drift,
          bottom: -360,
          background: 'radial-gradient(circle, rgba(255,138,0,0.18) 0%, rgba(255,138,0,0) 68%)',
        }}
      />
    </AbsoluteFill>
  );
};

const useEntrance = (delay: number) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - delay, fps, config: { damping: 200 } });
  return {
    opacity: interpolate(frame - delay, [0, 14], [0, 1], clamp),
    translate: `0px ${interpolate(s, [0, 1], [36, 0])}px`,
  };
};

/* ------------------------------ Scene 1: logo ------------------------------ */
const SceneLogo: React.FC = () => {
  const frame = useCurrentFrame();
  const scale = interpolate(spring({ frame, fps: 30, config: { damping: 200 } }), [0, 1], [0.86, 1]);
  const tag = useEntrance(22);
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT }}>
      <Img
        src={staticFile('logo.webp')}
        style={{ width: 620, scale: String(scale), opacity: interpolate(frame, [0, 10], [0, 1], clamp) }}
      />
      <div style={{ marginTop: 36, textAlign: 'center', ...tag }}>
        <div style={{ fontSize: 54, fontWeight: 700, color: INK, letterSpacing: '-0.03em' }}>
          The multiplayer AI study game
        </div>
        <div style={{ marginTop: 14, fontSize: 30, color: MUTED, fontWeight: 500 }}>
          Bluff your friends. Raid the exam boss. Beat the exam.
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* --------------------------- Scene 2: study sources ------------------------ */
const SOURCES = [
  { icon: '📝', label: 'Lecture notes' },
  { icon: '📄', label: 'PDF / Word' },
  { icon: '🌐', label: 'Webpage link' },
  { icon: '▶️', label: 'YouTube video' },
];

const SceneSources: React.FC = () => {
  const title = useEntrance(0);
  const sub = useEntrance(12);
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT }}>
      <div style={{ ...title, fontSize: 78, fontWeight: 700, color: INK, letterSpacing: '-0.035em', textAlign: 'center' }}>
        Turn anything into a quiz
      </div>
      <div style={{ ...sub, marginTop: 16, fontSize: 32, color: MUTED, fontWeight: 500 }}>
        Drop in your study material. CramJam does the rest.
      </div>
      <div style={{ marginTop: 56, display: 'flex', gap: 24 }}>
        {SOURCES.map((s, i) => {
          const appear = spring({ frame: frame - (24 + i * 8), fps: 30, config: { damping: 200 } });
          return (
            <div
              key={s.label}
              style={{
                opacity: interpolate(appear, [0, 1], [0, 1], clamp),
                translate: `0px ${interpolate(appear, [0, 1], [34, 0])}px`,
                background: '#FFFFFF',
                borderRadius: 28,
                padding: '30px 34px',
                width: 300,
                boxShadow: '0 18px 44px rgba(0,0,0,0.08), 0 1px 0 rgba(0,0,0,0.03)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 14,
              }}
            >
              <span style={{ fontSize: 54 }}>{s.icon}</span>
              <span style={{ fontSize: 28, fontWeight: 600, color: INK }}>{s.label}</span>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/* --------------------------- Scene 3: homepage footage --------------------- */
const SceneHomepage: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 200 } });
  const caption = useEntrance(16);
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT }}>
      <div style={{ ...caption, position: 'absolute', top: 56, textAlign: 'center' }}>
        <div style={{ fontSize: 46, fontWeight: 700, color: INK, letterSpacing: '-0.03em' }}>
          The real homepage, live on the web
        </div>
      </div>
      <div
        style={{
          marginTop: 44,
          width: 1500,
          height: 923,
          borderRadius: 26,
          overflow: 'hidden',
          background: '#FFFFFF',
          boxShadow: '0 30px 80px rgba(0,0,0,0.16), 0 0 0 1px rgba(0,0,0,0.06)',
          translate: `0px ${interpolate(enter, [0, 1], [60, 0])}px`,
          scale: String(interpolate(enter, [0, 1], [0.96, 1])),
          position: 'relative',
        }}
      >
        <div style={{ height: 44, background: '#F2F2F7', display: 'flex', alignItems: 'center', gap: 10, padding: '0 20px', borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
          <span style={{ width: 13, height: 13, borderRadius: 99, background: '#FF5F57' }} />
          <span style={{ width: 13, height: 13, borderRadius: 99, background: '#FEBC2E' }} />
          <span style={{ width: 13, height: 13, borderRadius: 99, background: '#28C840' }} />
          <div style={{ marginLeft: 20, flex: 1, height: 26, borderRadius: 8, background: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, color: MUTED, fontWeight: 500 }}>
            isgudtek.github.io/cramjam
          </div>
        </div>
        <div style={{ width: 1500, height: 879, overflow: 'hidden' }}>
          <OffthreadVideo
            src={staticFile('homepage.mp4')}
            muted
            style={{ width: 1500, height: 938, objectFit: 'cover', display: 'block' }}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ------------------------------- Scene 4: modes ---------------------------- */
const ModeCard: React.FC<{ delay: number; emoji: string; title: string; points: string[]; tint: string }> = ({
  delay,
  emoji,
  title,
  points,
  tint,
}) => {
  const frame = useCurrentFrame();
  const s = spring({ frame: frame - delay, fps: 30, config: { damping: 200 } });
  return (
    <div
      style={{
        opacity: interpolate(s, [0, 1], [0, 1], clamp),
        translate: `0px ${interpolate(s, [0, 1], [50, 0])}px`,
        width: 700,
        background: '#FFFFFF',
        borderRadius: 34,
        padding: '44px 48px',
        boxShadow: '0 24px 60px rgba(0,0,0,0.1), 0 0 0 1px rgba(0,0,0,0.03)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        <div style={{ width: 78, height: 78, borderRadius: 22, background: tint, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 40 }}>
          {emoji}
        </div>
        <div style={{ fontSize: 46, fontWeight: 700, color: INK, letterSpacing: '-0.03em' }}>{title}</div>
      </div>
      <div style={{ marginTop: 30, display: 'flex', flexDirection: 'column', gap: 18 }}>
        {points.map((p, i) => {
          const a = spring({ frame: frame - (delay + 14 + i * 8), fps: 30, config: { damping: 200 } });
          return (
            <div
              key={p}
              style={{
                opacity: interpolate(a, [0, 1], [0, 1], clamp),
                translate: `0px ${interpolate(a, [0, 1], [16, 0])}px`,
                fontSize: 30,
                color: MUTED,
                fontWeight: 500,
                display: 'flex',
                gap: 14,
                alignItems: 'center',
              }}
            >
              <span style={{ color: BLUE, fontWeight: 700 }}>✓</span> {p}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const SceneModes: React.FC = () => {
  const title = useEntrance(0);
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT }}>
      <div style={{ ...title, fontSize: 64, fontWeight: 700, color: INK, letterSpacing: '-0.03em' }}>
        Two ways to play with friends
      </div>
      <div style={{ marginTop: 44, display: 'flex', gap: 36 }}>
        <ModeCard
          delay={12}
          emoji="🎭"
          tint="rgba(0,113,227,0.1)"
          title="Bluff & Deduce"
          points={['Write a believable lie', 'Fool the room for points', 'Spot the real answer']}
        />
        <ModeCard
          delay={24}
          emoji="⚔️"
          tint="rgba(255,138,0,0.14)"
          title="Boss Raid"
          points={['Answer fast as a team', 'Streaks deal more damage', 'Defeat the Exam Boss']}
        />
      </div>
    </AbsoluteFill>
  );
};

/* ------------------------------ Scene 5: CTA ------------------------------- */
const SceneCta: React.FC = () => {
  const title = useEntrance(0);
  const sub = useEntrance(12);
  const frame = useCurrentFrame();
  const pulse = 1 + Math.sin(frame / 7) * 0.02;
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT }}>
      <div style={{ ...title, fontSize: 92, fontWeight: 700, color: INK, letterSpacing: '-0.04em', textAlign: 'center' }}>
        No login. No downloads.
      </div>
      <div style={{ ...title, marginTop: 4, fontSize: 92, fontWeight: 700, color: BLUE, letterSpacing: '-0.04em' }}>
        Just play.
      </div>
      <div style={{ ...sub, marginTop: 30, fontSize: 34, color: MUTED, fontWeight: 500 }}>
        End every match with a 60-second cheat sheet.
      </div>
      <div
        style={{
          ...sub,
          marginTop: 52,
          background: BLUE,
          color: '#FFFFFF',
          fontSize: 34,
          fontWeight: 700,
          padding: '26px 52px',
          borderRadius: 999,
          boxShadow: '0 20px 46px rgba(0,113,227,0.35)',
          scale: String(pulse),
        }}
      >
        Start a room at isgudtek.github.io/cramjam
      </div>
    </AbsoluteFill>
  );
};

/* ----------------------------- Scene 6: end card --------------------------- */
const SceneEnd: React.FC = () => {
  const frame = useCurrentFrame();
  const s = spring({ frame, fps: 30, config: { damping: 200 } });
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT }}>
      <Img src={staticFile('logo.webp')} style={{ width: 440, opacity: interpolate(s, [0, 1], [0, 1], clamp), scale: String(interpolate(s, [0, 1], [0.9, 1])) }} />
      <div style={{ marginTop: 24, fontSize: 38, fontWeight: 600, color: INK, letterSpacing: '-0.02em', opacity: interpolate(frame, [10, 24], [0, 1], clamp) }}>
        Bluff. Battle. Beat the exam.
      </div>
      <div style={{ marginTop: 10, fontSize: 28, color: MUTED, fontWeight: 500, opacity: interpolate(frame, [16, 30], [0, 1], clamp) }}>
        isgudtek.github.io/cramjam
      </div>
    </AbsoluteFill>
  );
};

const SceneFade: React.FC<{ children: React.ReactNode; duration: number }> = ({ children, duration }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 10, duration - 12, duration], [0, 1, 1, 0], clamp);
  return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
};

export const CramJamExplainer: React.FC = () => {
  return (
    <AbsoluteFill>
      <Backdrop />
      <Sequence from={0} durationInFrames={120}>
        <SceneFade duration={120}>
          <SceneLogo />
        </SceneFade>
      </Sequence>
      <Sequence from={120} durationInFrames={120}>
        <SceneFade duration={120}>
          <SceneSources />
        </SceneFade>
      </Sequence>
      <Sequence from={240} durationInFrames={240}>
        <SceneFade duration={240}>
          <SceneHomepage />
        </SceneFade>
      </Sequence>
      <Sequence from={480} durationInFrames={210}>
        <SceneFade duration={210}>
          <SceneModes />
        </SceneFade>
      </Sequence>
      <Sequence from={690} durationInFrames={120}>
        <SceneFade duration={120}>
          <SceneCta />
        </SceneFade>
      </Sequence>
      <Sequence from={810} durationInFrames={60}>
        <SceneEnd />
      </Sequence>
      <Sequence from={30} durationInFrames={740}>
        <Audio src={staticFile('voice.mp3')} volume={1} />
      </Sequence>
    </AbsoluteFill>
  );
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="CramJamExplainer"
        component={CramJamExplainer}
        durationInFrames={870}
        fps={30}
        width={1920}
        height={1080}
      />
    </>
  );
};
