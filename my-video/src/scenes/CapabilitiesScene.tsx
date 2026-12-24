import {
  Easing,
  Interactive,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { FONT_INTER, FONT_MONO } from "../fonts";

const CapabilityHeader: React.FC<{ readonly heading: string }> = ({
  heading,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-end",
        marginBottom: 48,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <Interactive.Div
          name="Capabilities label"
          style={{
            fontFamily: FONT_MONO,
            fontSize: 22,
            letterSpacing: 3,
            color: "#348888",
            opacity: interpolate(frame, [0.05 * fps, 0.45 * fps], [0, 1], {
              easing: Easing.bezier(0.22, 1, 0.36, 1),
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        >
          02 / CAPABILITIES
        </Interactive.Div>
        <Interactive.Div
          name="Capabilities heading"
          style={{
            fontFamily: FONT_INTER,
            fontSize: 78,
            fontWeight: 700,
            lineHeight: 1.05,
            letterSpacing: -3,
            color: "#FFFFFF",
            opacity: interpolate(frame, [0.12 * fps, 0.6 * fps], [0, 1], {
              easing: Easing.bezier(0.22, 1, 0.36, 1),
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
            translate: interpolate(
              frame,
              [0.12 * fps, 0.6 * fps],
              ["0px 18px", "0px 0px"],
              {
                easing: Easing.bezier(0.22, 1, 0.36, 1),
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              },
            ),
          }}
        >
          {heading}
        </Interactive.Div>
      </div>

      <Interactive.Div
        name="Creator studio badge"
        style={{
          fontFamily: FONT_MONO,
          fontSize: 20,
          letterSpacing: 2,
          color: "#8E9696",
          paddingBottom: 10,
          opacity: interpolate(frame, [0.25 * fps, 0.7 * fps], [0, 1], {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      >
        + CREATOR STUDIO
      </Interactive.Div>
    </div>
  );
};

const CapabilityCard: React.FC<{
  readonly name: string;
  readonly index: string;
  readonly title: string;
  readonly description: string;
  readonly delaySec: number;
}> = ({ name, index, title, description, delaySec }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  return (
    <Interactive.Div
      name={name}
      style={{
        backgroundColor: "#141416",
        border: "1px solid rgba(255, 255, 255, 0.09)",
        borderRadius: 20,
        padding: "40px 44px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 20,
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
        scale: interpolate(
          frame,
          [delaySec * fps, (delaySec + 0.45) * fps],
          [0.97, 1],
          {
            easing: Easing.bezier(0.22, 1, 0.36, 1),
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            output: "perceptual-scale",
          },
        ),
      }}
    >
      <div
        style={{
          fontFamily: FONT_MONO,
          fontSize: 20,
          letterSpacing: 2.5,
          color: "#348888",
        }}
      >
        {index}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div
          style={{
            fontFamily: FONT_INTER,
            fontSize: 42,
            fontWeight: 600,
            letterSpacing: -1,
            color: "#FFFFFF",
          }}
        >
          {title}
        </div>
        <div
          style={{
            fontFamily: FONT_INTER,
            fontSize: 28,
            lineHeight: 1.4,
            color: "#9AA3A3",
          }}
        >
          {description}
        </div>
      </div>
    </Interactive.Div>
  );
};

const CapabilitiesSceneInner = ({
  heading = "Built for listening & study.",
}: {
  readonly heading?: string;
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
          flexDirection: "column",
          justifyContent: "center",
          paddingLeft: 130,
          paddingRight: 130,
          paddingTop: 48,
          paddingBottom: 48,
        }}
      >
        <CapabilityHeader heading={heading} />
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gridTemplateRows: "1fr 1fr",
            gap: 28,
            height: 540,
          }}
        >
          <CapabilityCard
            name="Card Quran Tilawat"
            index="01 / QURAN TILAWAT"
            title="Synced Mushaf & Audio"
            description="114-Surah recitations with ayah sync and Urdu/English Kanz-ul-Iman."
            delaySec={0.22}
          />
          <CapabilityCard
            name="Card Naat and Bayans"
            index="02 / NAAT & BAYANS"
            title="Curated Ahl-us-Sunnah"
            description="Vocals-only Naat Sharif, lectures, Dua & Azkar, and Haramain radio."
            delaySec={0.32}
          />
          <CapabilityCard
            name="Card Classical Kutub"
            index="03 / CLASSICAL KUTUB"
            title="Offline PDF Library"
            description="Byte-range streaming Islamic books with bookmarks and saved downloads."
            delaySec={0.42}
          />
          <CapabilityCard
            name="Card Connect and Tools"
            index="04 / CONNECT & TOOLS"
            title="Halqah & Daily Utilities"
            description="Synced listening rooms, Salah times, Qibla compass, and Hijri calendar."
            delaySec={0.52}
          />
        </div>
      </div>
    </>
  );
};

export const CapabilitiesScene = Interactive.create({
  Component: CapabilitiesSceneInner,
  layout: "absolute-fill",
  schema: {
    ...Interactive.backgroundSchema,
    heading: {
      type: "string",
      default: "Built for listening & study.",
      description: "Section heading",
    },
  },
});
