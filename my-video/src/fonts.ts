import { loadFont as loadGeistMono } from "@remotion/google-fonts/GeistMono";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadNotoNaskhArabic } from "@remotion/google-fonts/NotoNaskhArabic";

const inter = loadInter("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin"],
});

const geistMono = loadGeistMono("normal", {
  weights: ["400", "500"],
  subsets: ["latin"],
});

const notoNaskhArabic = loadNotoNaskhArabic("normal", {
  weights: ["400", "600", "700"],
  subsets: ["arabic"],
});

export const FONT_INTER = inter.fontFamily;
export const FONT_MONO = geistMono.fontFamily;
export const FONT_ARABIC = notoNaskhArabic.fontFamily;
