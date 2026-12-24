import { linearTiming, TransitionSeries } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { CapabilitiesScene } from "./scenes/CapabilitiesScene";
import { ClosingScene } from "./scenes/ClosingScene";
import { OpeningScene } from "./scenes/OpeningScene";
import { ThesisScene } from "./scenes/ThesisScene";

export const TaffarusLaunch = () => {
  return (
    <TransitionSeries>
      <TransitionSeries.Sequence name="Opening" durationInFrames={100}>
        <OpeningScene
          subtitle="FREE · AD-FREE · AHL-US-SUNNAH"
          style={{
            backgroundColor: "#0A0B0C",
            justifyContent: "center",
            alignItems: "center",
          }}
        />
      </TransitionSeries.Sequence>

      <TransitionSeries.Transition
        presentation={fade()}
        timing={linearTiming({ durationInFrames: 15 })}
      />

      <TransitionSeries.Sequence name="Thesis" durationInFrames={100}>
        <ThesisScene
          headlineTop="Sacred knowledge."
          headlineBottom="Without distraction."
          body="Quran Tilawat, Naat Sharif, Bayans, and Classical Sunni Kutub — unified in one calm, ad-free platform."
          style={{
            backgroundColor: "#0C0C0F",
            justifyContent: "center",
            alignItems: "center",
          }}
        />
      </TransitionSeries.Sequence>

      <TransitionSeries.Transition
        presentation={fade()}
        timing={linearTiming({ durationInFrames: 15 })}
      />

      <TransitionSeries.Sequence name="Capabilities" durationInFrames={105}>
        <CapabilitiesScene
          heading="Built for listening & study."
          style={{
            backgroundColor: "#0A0B0C",
            justifyContent: "center",
            alignItems: "center",
          }}
        />
      </TransitionSeries.Sequence>

      <TransitionSeries.Transition
        presentation={fade()}
        timing={linearTiming({ durationInFrames: 15 })}
      />

      <TransitionSeries.Sequence name="Closing" durationInFrames={100}>
        <ClosingScene
          headline="Now live across every device."
          url="taffarus.com"
          style={{
            backgroundColor: "#0C0C0F",
            justifyContent: "center",
            alignItems: "center",
          }}
        />
      </TransitionSeries.Sequence>
    </TransitionSeries>
  );
};
