import { ChevronRightCircle, Sparkles } from "lucide-react-native";
import { useEffect, useState } from "react";
import {
  Animated as NativeAnimated,
  Pressable,
  Text,
  View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

interface OfferProgress {
  kind: "offer" | "free-delivery";
  title: string;
  remainingAmount: number;
  progress: number;
  unlocked: boolean;
}

interface ViewCartButtonProps {
  orderMode: string;
  activeCartTotalItems: number;
  offerProgress?: OfferProgress | null;
  dineInCartState?: string;
  submissionPhase?: string | null;
  submissionCountdown?: string | null;
  onPress: () => unknown;
  theme: {
    primary: string;
    card: string;
    border: string;
    text: string;
    muted: string;
    bg: string;
    isDark: boolean;
  };
  bottomOffset: number;
}

export default function ViewCartButton({
  orderMode,
  activeCartTotalItems,
  offerProgress = null,
  dineInCartState = "idle",
  submissionPhase,
  submissionCountdown,
  onPress,
  theme,
  bottomOffset,
}: ViewCartButtonProps) {
  const [pulse] = useState(() => new NativeAnimated.Value(1));

  useEffect(() => {
    if (!offerProgress) return;
    const animation = NativeAnimated.loop(
      NativeAnimated.sequence([
        NativeAnimated.timing(pulse, {
          toValue: 1.025,
          duration: 700,
          useNativeDriver: true,
        }),
        NativeAnimated.timing(pulse, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [offerProgress, pulse]);

  const shouldShow =
    activeCartTotalItems > 0 ||
    (orderMode === "Dine-in" && dineInCartState !== "idle");

  if (!shouldShow) return null;

  const isWaiting = orderMode === "Dine-in" && dineInCartState === "waiting";
  const isApproved = orderMode === "Dine-in" && dineInCartState === "approved";
  const isRejected = orderMode === "Dine-in" && dineInCartState === "rejected";

  let bgColor = theme.primary;
  if (isWaiting) bgColor = "#F59E0B";
  if (isRejected) bgColor = "#EF4444";

  const offerProgressLabel = !offerProgress
    ? ""
    : offerProgress.unlocked
      ? offerProgress.kind === "free-delivery"
        ? "Your order qualifies for free delivery."
        : "This offer applies to your cart."
      : `Add items worth ₹${Math.ceil(
          offerProgress.remainingAmount,
        )} more to qualify.`;

  return (
    <View
      className="absolute left-4 right-4 z-50"
      style={{ bottom: bottomOffset }}
    >
      {offerProgress && (
        <Animated.View
          entering={FadeInDown.duration(350)}
          className="mb-2 rounded-2xl border px-4 py-3"
          style={{
            backgroundColor: theme.card,
            borderColor: theme.border,
          }}
        >
          <View className="flex-row items-center">
            <View className="flex-1 pr-3">
              <Text
                className="text-sm font-black"
                style={{ color: theme.text }}
                numberOfLines={1}
              >
                {offerProgress.kind === "free-delivery" ? (
                  offerProgress.unlocked
                    ? "Free delivery unlocked"
                    : "Unlock free delivery"
                ) : (
                  <>
                    {offerProgress.unlocked ? "Offer ready: " : "Unlock "}
                    {offerProgress.title}
                  </>
                )}
              </Text>
              <Text
                className="mt-1 text-[11px] font-semibold"
                style={{ color: theme.muted }}
                numberOfLines={2}
              >
                {offerProgressLabel}
              </Text>
            </View>
            <Sparkles size={20} color={theme.primary} />
          </View>
          <View
            className="mt-2 h-1.5 overflow-hidden rounded-full"
            style={{
              backgroundColor: theme.isDark
                ? "rgba(255,255,255,0.12)"
                : "rgba(0,0,0,0.08)",
            }}
          >
            <View
              className="h-full rounded-full"
              style={{
                width: `${Math.min(
                  Math.max(offerProgress.progress, 0),
                  1,
                ) * 100}%`,
                backgroundColor: theme.primary,
              }}
            />
          </View>
        </Animated.View>
      )}
      <NativeAnimated.View
        style={[
          { width: "100%" },
          offerProgress ? { transform: [{ scale: pulse }] } : undefined,
        ]}
      >
        <Pressable
          onPress={onPress}
          className="w-full h-[55px] rounded-[20px] flex-row items-center justify-between px-6 shadow-md"
          style={{ backgroundColor: bgColor }}
        >
          {isWaiting ? (
            <>
              <Text className="text-white font-black text-[17px]">
                {submissionPhase === "submitting"
                  ? "Submitting to kitchen..."
                  : "Preparing order..."}
              </Text>
              <Text className="text-white font-black text-[17px]">
                {submissionPhase === "submitting"
                  ? "Please wait"
                  : submissionCountdown || "Please wait"}
              </Text>
            </>
          ) : isApproved ? (
            <>
              <Text className="text-white font-black text-[17px]">
                Order Submitted!
              </Text>
              <View className="flex-row items-center">
                <Text className="text-white font-black text-[17px] mr-2">
                  View
                </Text>
                <ChevronRightCircle size={22} color="#fff" strokeWidth={2.5} />
              </View>
            </>
          ) : isRejected ? (
            <>
              <Text className="text-white font-black text-[17px]">
                Order Not Submitted
              </Text>
              <View className="flex-row items-center">
                <Text className="text-white font-black text-[17px] mr-2">
                  View
                </Text>
                <ChevronRightCircle size={22} color="#fff" strokeWidth={2.5} />
              </View>
            </>
          ) : (
            <>
              <Text className="text-white font-black text-[17px]">
                {activeCartTotalItems} Item{activeCartTotalItems > 1 ? "s" : ""}{" "}
                added
              </Text>
              <View className="flex-row items-center">
                <Text className="text-white font-black text-[17px] mr-2">
                  View Cart
                </Text>
                <ChevronRightCircle size={22} color="#fff" strokeWidth={2.5} />
              </View>
            </>
          )}
        </Pressable>
      </NativeAnimated.View>
    </View>
  );
}
