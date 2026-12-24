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

const ClosingMarkAndTitle: React.FC<{ readonly headline: string }> = ({
  headline,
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
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 28,
          opacity: interpolate(frame, [0.05 * fps, 0.55 * fps], [0, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          scale: interpolate(frame, [0.05 * fps, 0.6 * fps], [0.95, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            output: "perceptual-scale",
          }),
        }}
      >
        <Img
          name="Closing Taffarus logo"
          src={staticFile("logo-mark.png")}
          style={{
            width: 84,
            height: 84,
            borderRadius: 999,
            border: "1px solid rgba(255, 255, 255, 0.14)",
          }}
        />
        <span
          dir="rtl"
          lang="ar"
          style={{
            fontFamily: FONT_ARABIC,
            fontSize: 56,
            fontWeight: 600,
            color: "#348888",
            lineHeight: 1.1,
          }}
        >
          تفرس
        </span>
      </div>

      <Interactive.Div
        name="Closing headline"
        style={{
          fontFamily: FONT_INTER,
          fontSize: 96,
          fontWeight: 700,
          lineHeight: 1.02,
          letterSpacing: -3.5,
          color: "#FFFFFF",
          textAlign: "center",
          opacity: interpolate(frame, [0.18 * fps, 0.72 * fps], [0, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          translate: interpolate(
            frame,
            [0.18 * fps, 0.72 * fps],
            ["0px 20px", "0px 0px"],
            {
              easing: Easing.bezier(0.22, 1, 0.36, 1),
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            },
          ),
        }}
      >
        {headline}
      </Interactive.Div>
    </div>
  );
};

const ClosingPlatformsAndCta: React.FC<{ readonly url: string }> = ({
  url,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 36,
        marginTop: 40,
        zIndex: 1,
      }}
    >
      <Interactive.Div
        name="Platform list"
        style={{
          display: "flex",
          gap: 16,
          fontFamily: FONT_MONO,
          fontSize: 22,
          letterSpacing: 1.5,
          color: "#C9D0D0",
          opacity: interpolate(frame, [0.38 * fps, 0.85 * fps], [0, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      >
        <span
          style={{
            padding: "12px 26px",
            borderRadius: 999,
            border: "1px solid rgba(255, 255, 255, 0.12)",
            backgroundColor: "#141416",
            whiteSpace: "nowrap",
          }}
        >
          Web / PWA
        </span>
        <span
          style={{
            padding: "12px 26px",
            borderRadius: 999,
            border: "1px solid rgba(255, 255, 255, 0.12)",
            backgroundColor: "#141416",
            whiteSpace: "nowrap",
          }}
        >
          Android
        </span>
        <span
          style={{
            padding: "12px 26px",
            borderRadius: 999,
            border: "1px solid rgba(255, 255, 255, 0.12)",
            backgroundColor: "#141416",
            whiteSpace: "nowrap",
          }}
        >
          iOS & iPadOS
        </span>
        <span
          style={{
            padding: "12px 26px",
            borderRadius: 999,
            border: "1px solid rgba(255, 255, 255, 0.12)",
            backgroundColor: "#141416",
            whiteSpace: "nowrap",
          }}
        >
          Windows · macOS · Linux
        </span>
      </Interactive.Div>

      <Interactive.Div
        name="Primary CTA pill"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 18,
          padding: "24px 52px",
          borderRadius: 999,
          backgroundColor: "#FFFFFF",
          color: "#0A0B0C",
          fontFamily: FONT_INTER,
          fontSize: 40,
          fontWeight: 700,
          letterSpacing: -1,
          opacity: interpolate(frame, [0.55 * fps, 1.05 * fps], [0, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          scale: interpolate(frame, [0.55 * fps, 1.05 * fps], [0.95, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            output: "perceptual-scale",
          }),
        }}
      >
        <div
          style={{
            width: 14,
            height: 14,
            borderRadius: 999,
            backgroundColor: "#2443FF",
          }}
        />
        <span>{url}</span>
      </Interactive.Div>
    </div>
  );
};

const ClosingFooter: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <Interactive.Div
      name="Closing footer"
      style={{
        position: "absolute",
        bottom: 76,
        left: 120,
        right: 120,
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        fontFamily: FONT_MONO,
        fontSize: 20,
        letterSpacing: 2.5,
        color: "#8E9696",
        opacity: interpolate(frame, [0.65 * fps, 1.15 * fps], [0, 1], {
          easing: Easing.bezier(0.22, 1, 0.36, 1),
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        }),
      }}
    >
      <span>BY ZAINAXES · LAYYAH, PAKISTAN</span>
      <span>TAFFARUS.COM/DOWNLOAD</span>
    </Interactive.Div>
  );
};

const ClosingSceneInner = ({
  headline = "Now live across every device.",
  url = "taffarus.com",
}: {
  readonly headline?: string;
  readonly url?: string;
}) => {
  return (
    <>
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
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: 0,
          bottom: 0,
          width: 1,
          backgroundColor: "rgba(255, 255, 255, 0.04)",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: "50%",
          left: 0,
          right: 0,
          height: 1,
          backgroundColor: "rgba(255, 255, 255, 0.04)",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 12,
          zIndex: 1,
        }}
      >
        <ClosingMarkAndTitle headline={headline} />
        <ClosingPlatformsAndCta url={url} />
      </div>
      <ClosingFooter />
    </>
  );
};

export const ClosingScene = Interactive.create({
  Component: ClosingSceneInner,
  layout: "absolute-fill",
  schema: {
    ...Interactive.backgroundSchema,
    headline: {
      type: "string",
      default: "Now live across every device.",
      description: "Closing headline",
    },
    url: {
      type: "string",
      default: "taffarus.com",
      description: "Call-to-action URL",
    },
  },
});
