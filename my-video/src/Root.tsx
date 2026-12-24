import { Composition, Folder } from "remotion";
import { MyComposition } from "./Composition";
import { CapabilitiesScene } from "./scenes/CapabilitiesScene";
import { ClosingScene } from "./scenes/ClosingScene";
import { OpeningScene } from "./scenes/OpeningScene";
import { ThesisScene } from "./scenes/ThesisScene";
import { TaffarusLaunch } from "./TaffarusLaunch";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="TaffarusLaunch"
        component={TaffarusLaunch}
        width={1920}
        height={1080}
        fps={30}
        durationInFrames={360}
      />
      <MyComposition />
      <Folder name="Scenes">
        <Composition
          id="OpeningScene"
          component={OpeningScene}
          width={1920}
          height={1080}
          fps={30}
          durationInFrames={100}
          defaultProps={{
            subtitle: "FREE · AD-FREE · AHL-US-SUNNAH",
            style: {
              backgroundColor: "#0A0B0C",
              justifyContent: "center",
              alignItems: "center",
            },
          }}
        />
        <Composition
          id="ThesisScene"
          component={ThesisScene}
          width={1920}
          height={1080}
          fps={30}
          durationInFrames={100}
          defaultProps={{
            headlineTop: "Sacred knowledge.",
            headlineBottom: "Without distraction.",
            body: "Quran Tilawat, Naat Sharif, Bayans, and Classical Sunni Kutub — unified in one calm, ad-free platform.",
            style: {
              backgroundColor: "#0C0C0F",
              justifyContent: "center",
              alignItems: "center",
            },
          }}
        />
        <Composition
          id="CapabilitiesScene"
          component={CapabilitiesScene}
          width={1920}
          height={1080}
          fps={30}
          durationInFrames={105}
          defaultProps={{
            heading: "Built for listening & study.",
            style: {
              backgroundColor: "#0A0B0C",
              justifyContent: "center",
              alignItems: "center",
            },
          }}
        />
        <Composition
          id="ClosingScene"
          component={ClosingScene}
          width={1920}
          height={1080}
          fps={30}
          durationInFrames={100}
          defaultProps={{
            headline: "Now live across every device.",
            url: "taffarus.com",
            style: {
              backgroundColor: "#0C0C0F",
              justifyContent: "center",
              alignItems: "center",
            },
          }}
        />
      </Folder>
    </>
  );
};
