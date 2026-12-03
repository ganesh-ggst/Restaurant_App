import { useEvent } from "expo";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { VideoView, useVideoPlayer } from "expo-video";
import { ChevronRight, Phone, X } from "lucide-react-native";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { useAppTheme } from "../../hooks/useAppTheme";
import { api } from "../../services/api";
import { startOtpAutofill, stopOtpAutofill } from "../../services/otp-autofill";
import {
  authScreenMediaApi,
  type ActiveAuthScreenMedia,
} from "../../services/api/auth-screen-media";
import {
  hasUsedGuestSkip,
  markGuestSkipUsed,
} from "../../services/guest-access";

function LoginScreenVideo({
  uri,
  onError,
}: {
  uri: string;
  onError: (message: string) => void;
}) {
  const player = useVideoPlayer({ uri }, (videoPlayer) => {
    videoPlayer.loop = true;
    videoPlayer.muted = true;
    videoPlayer.play();
  });
  const { status, error } = useEvent(player, "statusChange", {
    status: player.status,
  });

  useEffect(() => {
    if (status === "error") {
      onError(error?.message ?? "Unable to load login screen media.");
    }
  }, [error?.message, onError, status]);

  return (
    <VideoView
      player={player}
      contentFit="cover"
      nativeControls={false}
      style={StyleSheet.absoluteFill}
    />
  );
}

export default function LoginScreen() {
  const router = useRouter();
  const { branchId, favoriteItemId, continueToCart, cartMode } =
    useLocalSearchParams<{
      branchId?: string;
      favoriteItemId?: string;
      continueToCart?: string;
      cartMode?: string;
    }>();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();

  const [phone, setPhone] = useState("");
  const [savedLoginPhones, setSavedLoginPhones] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [skipAvailable, setSkipAvailable] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [error, setError] = useState<string>("");
  const [termsVisible, setTermsVisible] = useState(false);
  const [savedNumbersVisible, setSavedNumbersVisible] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [loginMediaResult, setLoginMediaResult] = useState<{
    branchId?: string;
    media: ActiveAuthScreenMedia | null;
    error?: string;
  } | null>(null);
  const [loginMediaLoadError, setLoginMediaLoadError] = useState<{
    url: string;
    message: string;
  } | null>(null);

  const inputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const otpRequestVersion = useRef(0);
  const imageWidth = Math.max(0, windowWidth - 40);
  const heroHeight = keyboardVisible
    ? Math.max(88, Math.min(156, windowHeight * 0.16, imageWidth / 1.7))
    : Math.max(150, Math.min(300, windowHeight * 0.28, imageWidth / 1.5));

  useEffect(() => {
    let isCurrent = true;

    void hasUsedGuestSkip()
      .then((skipUsed) => {
        if (isCurrent) setSkipAvailable(!skipUsed);
      })
      .catch((storageError: unknown) => {
        if (isCurrent) {
          setError(
            storageError instanceof Error
              ? storageError.message
              : "Unable to check guest access on this device.",
          );
        }
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  const validatePhone = (num: string) => {
    const regex = /^[6-9]\d{9}$/;
    return regex.test(num);
  };

  const applyPhoneNumber = (value: string) => {
    let digits = value.replace(/\D/g, "");
    if (digits.length === 12 && digits.startsWith("91")) {
      digits = digits.slice(2);
    } else if (digits.length === 11 && digits.startsWith("0")) {
      digits = digits.slice(1);
    }

    return digits.slice(0, 10);
  };

  const formatPhoneNumber = (value: string) =>
    `+91 ${value.slice(0, 5)} ${value.slice(5)}`;

  const closeSavedNumbers = () => {
    setSavedNumbersVisible(false);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const openSavedNumbers = () => {
    if (phone || savedLoginPhones.length === 0) return;
    inputRef.current?.blur();
    Keyboard.dismiss();
    setSavedNumbersVisible(true);
  };

  useFocusEffect(
    useCallback(() => {
      otpRequestVersion.current += 1;
      setError("");
      let isCurrent = true;

      void api
        .getSavedLoginPhones()
        .then((storedPhones) => {
          if (!isCurrent) return;

          const validPhones = [
            ...new Set(
              storedPhones
                .map(applyPhoneNumber)
                .filter((storedPhone) => /^[6-9]\d{9}$/.test(storedPhone)),
            ),
          ];
          setSavedLoginPhones(validPhones);

          if (validPhones.length > 0) {
            inputRef.current?.blur();
            Keyboard.dismiss();
            setSavedNumbersVisible(true);
          } else {
            setSavedNumbersVisible(false);
            inputRef.current?.focus();
          }
        })
        .catch((storageError: unknown) => {
          if (!isCurrent) return;
          console.error("Unable to load saved login numbers.", storageError);
        });

      return () => {
        isCurrent = false;
      };
    }, []),
  );

  useEffect(() => {
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const showSubscription = Keyboard.addListener(showEvent, () =>
      setKeyboardVisible(true),
    );
    const hideSubscription = Keyboard.addListener(hideEvent, () =>
      setKeyboardVisible(false),
    );

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  useEffect(() => {
    let isCurrent = true;

    void authScreenMediaApi
      .getActive("login", branchId)
      .then((media) => {
        if (isCurrent) {
          setLoginMediaResult({
            branchId,
            media,
            ...(!media
              ? { error: "No login screen media is configured." }
              : {}),
          });
        }
      })
      .catch((mediaError: unknown) => {
        console.error(
          "Unable to load the active login screen media.",
          mediaError,
        );
        if (isCurrent) {
          setLoginMediaResult({
            branchId,
            media: null,
            error:
              mediaError instanceof Error
                ? mediaError.message
                : "Unable to load login screen media.",
          });
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [branchId]);

  const currentLoginMediaResult =
    loginMediaResult?.branchId === branchId ? loginMediaResult : null;
  const loginScreenMedia = currentLoginMediaResult?.media ?? null;
  const loginMediaError =
    loginMediaLoadError && loginScreenMedia?.url === loginMediaLoadError.url
      ? loginMediaLoadError.message
      : currentLoginMediaResult?.error;
  const handleLoginMediaError = useCallback(
    (message: string) => {
      if (loginScreenMedia) {
        setLoginMediaLoadError({ url: loginScreenMedia.url, message });
      }
    },
    [loginScreenMedia],
  );

  const handleSendOtp = async () => {
    if (!validatePhone(phone)) {
      setError("Please enter a valid 10-digit mobile number");
      return;
    }

    setLoading(true);
    setError("");
    const requestVersion = otpRequestVersion.current;

    const fullPhoneNumber = `+91${phone}`;

    try {
      try {
        startOtpAutofill(true);
      } catch (error) {
        console.warn("Automatic SMS OTP reading is unavailable.", error);
      }

      await api.sendOtp(fullPhoneNumber);

      if (otpRequestVersion.current !== requestVersion) {
        stopOtpAutofill();
        return;
      }

      router.push({
        pathname: "/(auth)/verify-otp",
        params: {
          phone: fullPhoneNumber,
          ...(branchId ? { branchId } : {}),
          ...(favoriteItemId ? { favoriteItemId } : {}),
          ...(continueToCart ? { continueToCart } : {}),
          ...(cartMode ? { cartMode } : {}),
        },
      });
    } catch (err) {
      stopOtpAutofill();
      if (otpRequestVersion.current !== requestVersion) return;

      setError(
        err instanceof Error
          ? err.message
          : "Failed to send OTP. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSkip = async () => {
    if (!skipAvailable || skipping) return;

    setSkipping(true);
    setError("");
    try {
      await markGuestSkipUsed();
      setSkipAvailable(false);
      await api.clearLocalSession();
      router.replace({
        pathname: "/splash",
        params: {
          destination: "/(home)/(tabs)",
          isGuest: "true",
          ...(branchId ? { branchId } : {}),
        },
      });
    } catch (sessionError) {
      setError(
        sessionError instanceof Error
          ? sessionError.message
          : "Unable to start a guest session.",
      );
      setSkipping(false);
    }
  };

  const legalNotice = (
    <View className="items-center px-5 pt-1">
      <Text className="text-center text-[10px]" style={{ color: theme.muted }}>
        By continuing, you agree to our
      </Text>
      <View className="mt-0.5 flex-row items-center justify-center">
        <Pressable
          onPress={() => setTermsVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="View Terms and Conditions"
          hitSlop={8}
        >
          <Text
            className="text-[10px] font-bold"
            style={{ color: theme.primary }}
          >
            Terms & Conditions
          </Text>
        </Pressable>
        <Text className="text-[10px]" style={{ color: theme.muted }}>
          {" "}
          & Privacy Policy
        </Text>
      </View>
    </View>
  );

  return (
    <SafeAreaView
      className="flex-1"
      edges={["top", "left", "right"]}
      style={{ backgroundColor: theme.bg }}
    >
      <StatusBar style={theme.isDark ? "light" : "dark"} />

      <Modal
        visible={termsVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setTermsVisible(false)}
      >
        <View
          className="flex-1 items-center justify-center px-5"
          style={{ backgroundColor: "rgba(0, 0, 0, 0.55)" }}
        >
          <View
            className="w-full overflow-hidden rounded-3xl"
            style={{
              maxHeight: "82%",
              backgroundColor: theme.card,
              borderColor: theme.border,
              borderWidth: 1,
            }}
          >
            <View
              className="flex-row items-center justify-between border-b px-5 py-4"
              style={{ borderBottomColor: theme.border }}
            >
              <Text className="text-lg font-bold" style={{ color: theme.text }}>
                Terms & Conditions
              </Text>
              <Pressable
                onPress={() => setTermsVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Close Terms and Conditions"
                hitSlop={10}
              >
                <X size={22} color={theme.muted} />
              </Pressable>
            </View>

            <ScrollView
              className="px-5"
              contentContainerStyle={{ paddingVertical: 18 }}
              showsVerticalScrollIndicator={false}
            >
              <Text
                className="mb-5 text-sm leading-5"
                style={{ color: theme.muted }}
              >
                Please read these terms before using the app or placing an
                order.
              </Text>

              <Text
                className="mb-1 text-sm font-bold"
                style={{ color: theme.text }}
              >
                Using the app
              </Text>
              <Text
                className="mb-4 text-sm leading-5"
                style={{ color: theme.muted }}
              >
                Use the app lawfully and provide accurate information when
                ordering. Your phone number may be used to verify your account
                and provide order updates.
              </Text>

              <Text
                className="mb-1 text-sm font-bold"
                style={{ color: theme.text }}
              >
                Orders and availability
              </Text>
              <Text
                className="mb-4 text-sm leading-5"
                style={{ color: theme.muted }}
              >
                Menu items, prices, and availability may change. Review your
                order details and any applicable charges before confirming.
                order changes or cancellations are subject to the
                restaurant&apos;s policy.
              </Text>

              <Text
                className="mb-1 text-sm font-bold"
                style={{ color: theme.text }}
              >
                Updates
              </Text>
              <Text
                className="text-sm leading-5"
                style={{ color: theme.muted }}
              >
                These terms may be updated from time to time. Please review them
                when using the app.
              </Text>
            </ScrollView>

            <View className="px-5 pb-5">
              <Button
                title="Got it"
                onPress={() => setTermsVisible(false)}
                className="py-2.5"
              />
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={savedNumbersVisible}
        transparent
        animationType="fade"
        onRequestClose={closeSavedNumbers}
      >
        <View
          className="flex-1 items-center justify-center px-5"
          pointerEvents="box-none"
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss saved numbers"
            onPress={closeSavedNumbers}
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: "rgba(8, 24, 16, 0.62)" },
            ]}
          />
          <View
            className="w-full overflow-hidden rounded-[28px] border"
            style={{
              maxHeight: "70%",
              backgroundColor: theme.card,
              borderColor: theme.border,
              elevation: 16,
              shadowColor: "#000",
              shadowOffset: { width: 0, height: 12 },
              shadowOpacity: 0.2,
              shadowRadius: 24,
            }}
          >
            <View
              className="flex-row items-center px-5 py-5"
              style={{ backgroundColor: theme.primary }}
            >
              <View
                className="mr-3 h-12 w-12 items-center justify-center rounded-2xl"
                style={{ backgroundColor: "rgba(255,255,255,0.18)" }}
              >
                <Phone size={23} color={theme.primaryForeground} />
              </View>
              <View className="flex-1">
                <Text
                  className="text-lg font-bold"
                  style={{ color: theme.primaryForeground }}
                >
                  Welcome back
                </Text>
                <Text
                  className="mt-0.5 text-xs"
                  style={{ color: theme.primaryForeground, opacity: 0.85 }}
                >
                  Choose a number to continue
                </Text>
              </View>
            </View>

            <ScrollView
              className="px-4"
              contentContainerStyle={{ gap: 10, paddingVertical: 16 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {savedLoginPhones.map((savedPhone) => (
                <Pressable
                  key={savedPhone}
                  onPress={() => {
                    otpRequestVersion.current += 1;
                    setPhone(savedPhone);
                    setError("");
                    setSavedNumbersVisible(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Use ${formatPhoneNumber(savedPhone)}`}
                  className="flex-row items-center rounded-2xl border px-4 py-3.5"
                  style={({ pressed }) => ({
                    backgroundColor: pressed ? theme.bg : theme.card,
                    borderColor: theme.border,
                    opacity: pressed ? 0.82 : 1,
                  })}
                >
                  <View
                    className="mr-3 h-10 w-10 items-center justify-center rounded-full"
                    style={{ backgroundColor: theme.bg }}
                  >
                    <Phone size={18} color={theme.primary} />
                  </View>
                  <View className="flex-1">
                    <Text
                      className="text-base font-bold"
                      style={{ color: theme.text }}
                    >
                      {formatPhoneNumber(savedPhone)}
                    </Text>
                    <Text
                      className="mt-0.5 text-[11px]"
                      style={{ color: theme.muted }}
                    >
                      Saved on this device
                    </Text>
                  </View>
                  <ChevronRight size={20} color={theme.muted} />
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Animated.View className="flex-grow pb-3">
            <View
              className="relative w-full px-5"
              style={{
                height: heroHeight,
                marginTop: 4,
              }}
            >
              <View className="h-full w-full overflow-hidden rounded-[28px]">
                {loginScreenMedia?.mediaType === "video" ? (
                  <LoginScreenVideo
                    key={loginScreenMedia.url}
                    uri={loginScreenMedia.url}
                    onError={handleLoginMediaError}
                  />
                ) : loginScreenMedia?.mediaType === "image" ? (
                  <Image
                    source={{ uri: loginScreenMedia.url }}
                    className="h-full w-full"
                    resizeMode="cover"
                    onError={() =>
                    handleLoginMediaError("Unable to load login screen media.")
                  }
                  />
                ) : (
                  <View
                    className="h-full w-full items-center justify-center px-6"
                    style={{ backgroundColor: theme.card }}
                  >
                    {!currentLoginMediaResult ? (
                      <ActivityIndicator color={theme.primary} />
                    ) : (
                      <Text
                        className="text-center text-sm"
                        style={{ color: theme.muted }}
                      >
                        {loginMediaError || "Login screen media is unavailable."}
                      </Text>
                    )}
                  </View>
                )}
              </View>
            </View>

            <Animated.View
              className="px-5"
              style={{ marginTop: keyboardVisible ? 18 : 34 }}
            >
              <Text className="text-2xl font-bold" style={{ color: theme.text }}>
                Delicious food,{"\n"}
                <Text style={{ color: theme.primary }}>crafted for you.</Text>
              </Text>

              <View className="min-h-[20px] mb-1 justify-center">
                {error ? (
                  <Animated.View
                    entering={FadeIn.duration(200)}
                    exiting={FadeOut.duration(150)}
                  >
                    <Text
                      className="text-xs font-medium ml-1"
                      style={{ color: theme.danger }}
                    >
                      {error}
                    </Text>
                  </Animated.View>
                ) : null}
              </View>

              <Card variant="default" className="p-3">
                <Text
                  className="mb-1 text-[11px] font-medium"
                  style={{ color: theme.text }}
                >
                  Get Started With Your Whatsapp Number
                </Text>
                <Input
                  ref={inputRef}
                  placeholder="Enter mobile number"
                  value={phone}
                  onChangeText={(text) => {
                    const numericText = applyPhoneNumber(text);
                    otpRequestVersion.current += 1;
                    setPhone(numericText);
                    setError("");
                  }}
                  keyboardType="number-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                  maxLength={15}
                  editable
                  onPressIn={openSavedNumbers}
                  prefix={
                    <View
                      className="flex-row items-center border-r pr-3 mr-1"
                      style={{ borderRightColor: theme.border }}
                    >
                      <Text className="text-lg mr-2">🇮🇳</Text>
                      <Text
                        className="text-sm font-semibold"
                        style={{ color: theme.text }}
                      >
                        +91
                      </Text>
                    </View>
                  }
                />

                <Button
                  title="Continue"
                  onPress={handleSendOtp}
                  loading={loading}
                  disabled={phone.length !== 10}
                  className="py-2.5 mt-1"
                />
              </Card>

              {skipAvailable ? (
                <Pressable
                  onPress={() => void handleSkip()}
                  disabled={skipping}
                  className="mt-2 py-2 self-center px-4"
                >
                  <Text
                    className="text-lg font-semibold"
                    style={{ color: theme.muted }}
                  >
                    {skipping ? "Starting..." : "Skip for now"}
                    {!skipping ? (
                      <Text style={{ color: theme.primary }}> →</Text>
                    ) : null}
                  </Text>
                </Pressable>
              ) : null}

              {keyboardVisible ? (
                <View className="mt-0.5">{legalNotice}</View>
              ) : null}
            </Animated.View>

            {!keyboardVisible ? (
              <View
                className="pt-1"
                style={{ marginTop: "auto", paddingBottom: insets.bottom + 8 }}
              >
                {legalNotice}
              </View>
            ) : (
              <View style={{ height: insets.bottom + 8 }} />
            )}
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
