import React from "react";
import { View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

export type MascotMood = "happy" | "calm" | "celebrate" | "assistant" | "encouraging";

/**
 * Custom 3D-shaded DayPilot AI Companion Mascot SVG inspired by the soft friendly
 * companion characters in the user's reference templates (zero external image failure risk).
 */
export function PilotMascot({
  mood = "happy",
  size = 112,
}: {
  mood?: MascotMood;
  size?: number;
}) {
  const isCelebrate = mood === "celebrate";
  const isCalm = mood === "calm";
  const isAssistant = mood === "assistant";
  const isEncouraging = mood === "encouraging";

  const bodyStart = isCelebrate
    ? "#FEF08A"
    : isAssistant
    ? "#FFFFFF"
    : isCalm
    ? "#C4B5FD"
    : "#FFFFFF";
  const bodyEnd = isCelebrate
    ? "#FBBF24"
    : isAssistant
    ? "#E0E7FF"
    : isCalm
    ? "#8B7CF6"
    : "#DDD6FE";

  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} viewBox="0 0 140 140">
        <Defs>
          <RadialGradient id="bodyGrad" cx="38%" cy="28%" r="72%">
            <Stop offset="0%" stopColor={bodyStart} />
            <Stop offset="100%" stopColor={bodyEnd} />
          </RadialGradient>
          <LinearGradient id="visorGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#312E81" />
            <Stop offset="100%" stopColor="#1E1B4B" />
          </LinearGradient>
          <LinearGradient id="badgeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#6EE7B7" />
            <Stop offset="100%" stopColor="#38BDF8" />
          </LinearGradient>
          <RadialGradient id="platformGrad" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#A78BFA" stopOpacity="0.35" />
            <Stop offset="100%" stopColor="#A78BFA" stopOpacity="0" />
          </RadialGradient>
        </Defs>

        {/* Soft ground glow */}
        <Ellipse cx="70" cy="124" rx="44" ry="11" fill="url(#platformGrad)" />

        {/* Decorative floating sparkles / confetti */}
        {isCelebrate ? (
          <>
            <Circle cx="22" cy="30" r="5" fill="#FB7185" />
            <Circle cx="118" cy="26" r="6" fill="#34D399" />
            <Rect x="108" y="48" width="9" height="5" rx="2.5" fill="#8B7CF6" transform="rotate(25 112 50)" />
            <Rect x="18" y="54" width="10" height="5" rx="2.5" fill="#F59E0B" transform="rotate(-30 23 56)" />
            <Circle cx="70" cy="12" r="4" fill="#38BDF8" />
          </>
        ) : (
          <>
            <Circle cx="24" cy="36" r="4" fill="#A78BFA" opacity="0.65" />
            <Circle cx="116" cy="32" r="5" fill="#6EE7B7" opacity="0.75" />
            <Circle cx="112" cy="56" r="3" fill="#FDA4AF" opacity="0.8" />
          </>
        )}

        {/* Cute antenna / halo accent for assistant & happy modes */}
        <Path
          d="M70 28 L70 17"
          stroke="#8B7CF6"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <Circle cx="70" cy="15" r="5.5" fill="url(#badgeGrad)" />

        {/* Left & Right stubby waving arms */}
        <Ellipse
          cx={isCelebrate ? "26" : "29"}
          cy={isCelebrate ? "64" : "80"}
          rx="11"
          ry="16"
          fill="url(#bodyGrad)"
          transform={isCelebrate ? "rotate(-42 26 64)" : "rotate(22 29 80)"}
        />
        <Ellipse
          cx={isCelebrate ? "114" : "111"}
          cy={isCelebrate ? "64" : "80"}
          rx="11"
          ry="16"
          fill="url(#bodyGrad)"
          transform={isCelebrate ? "rotate(42 114 64)" : "rotate(-22 111 80)"}
        />

        {/* Chubby rounded body */}
        <Rect x="32" y="30" width="76" height="86" rx="38" fill="url(#bodyGrad)" />

        {/* Glossy 3D highlight on head */}
        <Ellipse cx="54" cy="44" rx="14" ry="7" fill="#FFFFFF" opacity="0.55" transform="rotate(-18 54 44)" />

        {/* Faceplate or plush face */}
        {isAssistant ? (
          <>
            <Rect x="42" y="48" width="56" height="32" rx="16" fill="url(#visorGrad)" />
            <Circle cx="58" cy="64" r="5" fill="#67E8F9" />
            <Circle cx="82" cy="64" r="5" fill="#67E8F9" />
            <Path
              d="M65 69 Q70 73 75 69"
              stroke="#67E8F9"
              strokeWidth="2.6"
              strokeLinecap="round"
              fill="none"
            />
          </>
        ) : (
          <>
            {/* Rosy cheeks */}
            <Ellipse cx="49" cy="70" rx="6.5" ry="3.8" fill="#FDA4AF" opacity="0.7" />
            <Ellipse cx="91" cy="70" rx="6.5" ry="3.8" fill="#FDA4AF" opacity="0.7" />

            {/* Eyes */}
            {isCalm ? (
              <>
                <Path d="M51 61 Q56 66 61 61" stroke="#1E1B3A" strokeWidth="3.2" strokeLinecap="round" fill="none" />
                <Path d="M79 61 Q84 66 89 61" stroke="#1E1B3A" strokeWidth="3.2" strokeLinecap="round" fill="none" />
              </>
            ) : isCelebrate ? (
              <>
                <Path d="M51 63 Q56 56 61 63" stroke="#1E1B3A" strokeWidth="3.4" strokeLinecap="round" fill="none" />
                <Path d="M79 63 Q84 56 89 63" stroke="#1E1B3A" strokeWidth="3.4" strokeLinecap="round" fill="none" />
              </>
            ) : (
              <>
                <Circle cx="56" cy="60" r="5" fill="#1E1B3A" />
                <Circle cx="54.2" cy="58.2" r="1.8" fill="#FFFFFF" />
                <Circle cx="84" cy="60" r="5" fill="#1E1B3A" />
                <Circle cx="82.2" cy="58.2" r="1.8" fill="#FFFFFF" />
              </>
            )}

            {/* Mouth */}
            {isEncouraging ? (
              <Path d="M64 70 Q70 74 76 70" stroke="#1E1B3A" strokeWidth="3" strokeLinecap="round" fill="none" />
            ) : (
              <Path
                d="M62 69 Q70 78 78 69"
                stroke="#1E1B3A"
                strokeWidth="3.2"
                strokeLinecap="round"
                fill="none"
              />
            )}
          </>
        )}

        {/* Chest emblem badge */}
        <Circle cx="70" cy="96" r="10" fill="url(#badgeGrad)" opacity="0.92" />
        <Path
          d="M65.5 96 L68.8 99.3 L75 92.8"
          stroke="#FFFFFF"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />

        {/* Little feet */}
        <Ellipse cx="54" cy="116" rx="10" ry="6" fill="#C4B5FD" />
        <Ellipse cx="86" cy="116" rx="10" ry="6" fill="#C4B5FD" />
      </Svg>
    </View>
  );
}
