import {
  Easing,
  Interactive,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { FONT_INTER, FONT_MONO } from "../fonts";

const ThesisLeftColumn: React.FC<{
  readonly headlineTop: string;
  readonly headlineBottom: string;
  readonly body: string;
}> = ({ headlineTop, headlineBottom, body }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <div
      style={{
        flex: 1.2,
        display: "flex",
        flexDirection: "column",
        gap: 32,
      }}
    >
      <Interactive.Div
        name="Section label"
        style={{
          fontFamily: FONT_MONO,
          fontSize: 22,
          letterSpacing: 3,
          color: "#348888",
          opacity: interpolate(frame, [0.08 * fps, 0.5 * fps], [0, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      >
        01 / THESIS
      </Interactive.Div>

      <Interactive.Div
        name="Thesis headline"
        style={{
          fontFamily: FONT_INTER,
          fontSize: 96,
          fontWeight: 700,
          lineHeight: 1.03,
          letterSpacing: -3.5,
          color: "#FFFFFF",
          opacity: interpolate(frame, [0.16 * fps, 0.65 * fps], [0, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          translate: interpolate(
            frame,
            [0.16 * fps, 0.65 * fps],
            ["0px 20px", "0px 0px"],
            {
              easing: Easing.bezier(0.22, 1, 0.36, 1),
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            },
          ),
        }}
      >
        <div>{headlineTop}</div>
        <div style={{ color: "#8E9696" }}>{headlineBottom}</div>
      </Interactive.Div>

      <Interactive.Div
        name="Thesis body"
        style={{
          fontFamily: FONT_INTER,
          fontSize: 36,
          fontWeight: 400,
          lineHeight: 1.45,
          color: "#C9D0D0",
          maxWidth: 820,
          opacity: interpolate(frame, [0.32 * fps, 0.85 * fps], [0, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          translate: interpolate(
            frame,
            [0.32 * fps, 0.85 * fps],
            ["0px 16px", "0px 0px"],
            {
              easing: Easing.bezier(0.22, 1, 0.36, 1),
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            },
          ),
        }}
      >
        {body}
      </Interactive.Div>
    </div>
  );
};

const ThesisMetricRow: React.FC<{
  readonly name: string;
  readonly value: string;
  readonly label: string;
  readonly detail: string;
  readonly delaySec: number;
  readonly showBorder: boolean;
}> = ({ name, value, label, detail, delaySec, showBorder }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <Interactive.Div
      name={name}
      style={{
        display: "flex",
        alignItems: "baseline",
        justifyContent: "space-between",
        paddingTop: 28,
        paddingBottom: 28,
        borderBottom: showBorder
          ? "1px solid rgba(255, 255, 255, 0.08)"
          : "none",
        opacity: interpolate(
          frame,
          [delaySec * fps, (delaySec + 0.45) * fps],
          [0, 1],
          {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          },
        ),
        translate: interpolate(
          frame,
          [delaySec * fps, (delaySec + 0.45) * fps],
          ["0px 12px", "0px 0px"],
          {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          },
        ),
      }}
    >
      <div
        style={{
          fontFamily: FONT_INTER,
          fontSize: 64,
          fontWeight: 700,
          letterSpacing: -2,
          color: "#FFFFFF",
          minWidth: 160,
        }}
      >
        {value}
      </div>
      <div style={{ textAlign: "right" }}>
        <div
          style={{
            fontFamily: FONT_MONO,
            fontSize: 20,
            letterSpacing: 2,
            color: "#348888",
            marginBottom: 6,
          }}
        >
          {label}
        </div>
        <div
          style={{
            fontFamily: FONT_INTER,
            fontSize: 23,
            color: "#9AA3A3",
            whiteSpace: "nowrap",
          }}
        >
          {detail}
        </div>
      </div>
    </Interactive.Div>
  );
};

const ThesisSpecCard: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <Interactive.Div
      name="Platform metrics card"
      style={{
        width: 620,
        flexShrink: 0,
        backgroundColor: "#141416",
        border: "1px solid rgba(255, 255, 255, 0.09)",
        borderRadius: 24,
        padding: "24px 44px",
        opacity: interpolate(frame, [0.22 * fps, 0.7 * fps], [0, 1], {
          easing: Easing.bezier(0.22, 1, 0.36, 1),
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        }),
        scale: interpolate(frame, [0.22 * fps, 0.75 * fps], [0.96, 1], {
          easing: Easing.bezier(0.22, 1, 0.36, 1),
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          output: "perceptual-scale",
        }),
      }}
    >
      <ThesisMetricRow
        name="Metric 114 Surahs"
        value="114"
        label="SURAHS"
        detail="Synced Mushaf & Kanz-ul-Iman"
        delaySec={0.32}
        showBorder={true}
      />
      <ThesisMetricRow
        name="Metric zero ads"
        value="0"
        label="ADS"
        detail="Free forever · Zero clutter"
        delaySec={0.44}
        showBorder={true}
      />
      <ThesisMetricRow
        name="Metric live streams"
        value="24/7"
        label="HARAMAIN"
        detail="Live radio streams"
        delaySec={0.56}
        showBorder={false}
      />
    </Interactive.Div>
  );
};

const ThesisSceneInner = ({
  headlineTop = "Sacred knowledge.",
  headlineBottom = "Without distraction.",
  body = "Quran Tilawat, Naat Sharif, Bayans, and Classical Sunni Kutub — unified in one calm, ad-free platform.",
}: {
  readonly headlineTop?: string;
  readonly headlineBottom?: string;
  readonly body?: string;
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
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 80,
          paddingLeft: 130,
          paddingRight: 130,
        }}
      >
        <ThesisLeftColumn
          headlineTop={headlineTop}
          headlineBottom={headlineBottom}
          body={body}
        />
        <ThesisSpecCard />
      </div>
    </>
  );
};

export const ThesisScene = Interactive.create({
  Component: ThesisSceneInner,
  layout: "absolute-fill",
  schema: {
    ...Interactive.backgroundSchema,
    headlineTop: {
      type: "string",
      default: "Sacred knowledge.",
      description: "Primary headline line",
    },
    headlineBottom: {
      type: "string",
      default: "Without distraction.",
      description: "Secondary headline line",
    },
    body: {
      type: "string",
      default:
        "Quran Tilawat, Naat Sharif, Bayans, and Classical Sunni Kutub — unified in one calm, ad-free platform.",
      description: "Supporting copy",
    },
  },
});
