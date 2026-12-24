import {
  Easing,
  Img,
  Interactive,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { FONT_ARABIC, FONT_INTER, FONT_MONO } from "../fonts";

const AxisGrid: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        opacity: interpolate(frame, [0, 0.7 * fps], [0, 1], {
          easing: Easing.bezier(0.22, 1, 0.36, 1),
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        }),
      }}
    >
      {/* Subtle architectural coordinate crosshairs */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: 0,
          bottom: 0,
          width: 1,
          backgroundColor: "rgba(255, 255, 255, 0.05)",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: "50%",
          left: 0,
          right: 0,
          height: 1,
          backgroundColor: "rgba(255, 255, 255, 0.05)",
        }}
      />
      {/* Corner registration marks */}
      <div
        style={{
          position: "absolute",
          top: 64,
          left: 96,
          width: 24,
          height: 24,
          borderTop: "1px solid rgba(255, 255, 255, 0.22)",
          borderLeft: "1px solid rgba(255, 255, 255, 0.22)",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: 64,
          right: 96,
          width: 24,
          height: 24,
          borderTop: "1px solid rgba(255, 255, 255, 0.22)",
          borderRight: "1px solid rgba(255, 255, 255, 0.22)",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: 64,
          left: 96,
          width: 24,
          height: 24,
          borderBottom: "1px solid rgba(255, 255, 255, 0.22)",
          borderLeft: "1px solid rgba(255, 255, 255, 0.22)",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: 64,
          right: 96,
          width: 24,
          height: 24,
          borderBottom: "1px solid rgba(255, 255, 255, 0.22)",
          borderRight: "1px solid rgba(255, 255, 255, 0.22)",
        }}
      />
      {/* Top ceramic teal subtle accent hairline */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 3,
          backgroundColor: "#348888",
          opacity: 0.75,
        }}
      />
    </div>
  );
};

const OpeningHeader: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <Interactive.Div
      name="Opening metadata"
      style={{
        position: "absolute",
        top: 84,
        left: 120,
        right: 120,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        fontFamily: FONT_MONO,
        fontSize: 22,
        letterSpacing: 3,
        color: "#8E9696",
        opacity: interpolate(frame, [0.15 * fps, 0.7 * fps], [0, 1], {
          easing: Easing.bezier(0.22, 1, 0.36, 1),
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        }),
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <div
          style={{
            width: 8,
            height: 8,
            borderRadius: 999,
            backgroundColor: "#2443FF",
          }}
        />
        <span>ZAINAXES · LAUNCH</span>
      </div>
      <span>V1.0.32 · 2026</span>
    </Interactive.Div>
  );
};

const OpeningCenterpiece: React.FC<{ readonly subtitle: string }> = ({
  subtitle,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 24,
        zIndex: 1,
      }}
    >
      <Img
        name="Taffarus logo"
        src={staticFile("logo-mark.png")}
        style={{
          width: 152,
          height: 152,
          borderRadius: 999,
          border: "1px solid rgba(255, 255, 255, 0.12)",
          opacity: interpolate(frame, [0.05 * fps, 0.55 * fps], [0, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          scale: interpolate(frame, [0.05 * fps, 0.65 * fps], [0.94, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            output: "perceptual-scale",
          }),
        }}
      />

      <Interactive.Div
        name="Arabic wordmark"
        dir="rtl"
        lang="ar"
        style={{
          fontFamily: FONT_ARABIC,
          fontSize: 64,
          fontWeight: 600,
          lineHeight: 1.2,
          color: "#348888",
          marginTop: 6,
          opacity: interpolate(frame, [0.22 * fps, 0.72 * fps], [0, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          translate: interpolate(
            frame,
            [0.22 * fps, 0.72 * fps],
            ["0px 14px", "0px 0px"],
            {
              easing: Easing.bezier(0.22, 1, 0.36, 1),
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            },
          ),
        }}
      >
        تفرس
      </Interactive.Div>

      <Interactive.Div
        name="Hero title"
        style={{
          fontFamily: FONT_INTER,
          fontSize: 136,
          fontWeight: 700,
          lineHeight: 0.96,
          letterSpacing: -5,
          color: "#FFFFFF",
          opacity: interpolate(frame, [0.3 * fps, 0.85 * fps], [0, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          translate: interpolate(
            frame,
            [0.3 * fps, 0.85 * fps],
            ["0px 22px", "0px 0px"],
            {
              easing: Easing.bezier(0.22, 1, 0.36, 1),
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            },
          ),
        }}
      >
        TAFFARUS
      </Interactive.Div>

      <Interactive.Div
        name="Accent rule"
        style={{
          width: 140,
          height: 2,
          backgroundColor: "#348888",
          marginTop: 6,
          marginBottom: 6,
          opacity: interpolate(frame, [0.55 * fps, 1.0 * fps], [0, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          scale: interpolate(frame, [0.55 * fps, 1.1 * fps], [0.2, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      />

      <Interactive.Div
        name="Hero tagline pill"
        style={{
          fontFamily: FONT_MONO,
          fontSize: 24,
          fontWeight: 500,
          letterSpacing: 3,
          color: "#E5E5E7",
          padding: "16px 34px",
          borderRadius: 999,
          border: "1px solid rgba(52, 136, 136, 0.45)",
          backgroundColor: "#141416",
          opacity: interpolate(frame, [0.65 * fps, 1.2 * fps], [0, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          translate: interpolate(
            frame,
            [0.65 * fps, 1.2 * fps],
            ["0px 14px", "0px 0px"],
            {
              easing: Easing.bezier(0.22, 1, 0.36, 1),
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            },
          ),
        }}
      >
        {subtitle}
      </Interactive.Div>
    </div>
  );
};

const OpeningSceneInner = ({
  subtitle = "FREE · AD-FREE · AHL-US-SUNNAH",
}: {
  readonly subtitle?: string;
}) => {
  return (
    <>
      <AxisGrid />
      <OpeningHeader />
      <OpeningCenterpiece subtitle={subtitle} />
    </>
  );
};

export const OpeningScene = Interactive.create({
  Component: OpeningSceneInner,
  layout: "absolute-fill",
  schema: {
    ...Interactive.backgroundSchema,
    subtitle: {
      type: "string",
      default: "FREE · AD-FREE · AHL-US-SUNNAH",
      description: "Tagline pill",
    },
  },
});
