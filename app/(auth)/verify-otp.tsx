import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, { FadeIn, FadeOut, Layout } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "../../components/ui/Button";
import { useAppTheme } from "../../hooks/useAppTheme";
import { api } from "../../services/api";
import { managerProfileApi } from "../../services/api/manager-profile";
import { addFavoriteIfMissing } from "../../services/customer-favorites";
import {
  startOtpAutofill,
  stopOtpAutofill,
  subscribeToOtpAutofill,
} from "../../services/otp-autofill";
import {
  getAuthDestination,
  isKnownManagerType,
} from "../../services/authRouting";

export default function VerifyOtpScreen() {
  const router = useRouter();
  const theme = useAppTheme();

  const { phone, branchId, favoriteItemId, continueToCart, cartMode } =
    useLocalSearchParams<{
      phone: string;
      branchId?: string;
      favoriteItemId?: string;
      continueToCart?: string;
      cartMode?: string;
    }>();
  const normalizedPhone = phone?.replace(/\s/g, "+") || "";

  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [error, setError] = useState<string>("");

  const inputRef = useRef<any>(null);
  const verificationInProgress = useRef(false);

  useFocusEffect(
    useCallback(() => {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 350);
      return () => clearTimeout(timer);
    }, []),
  );

  const handleVerifyCode = useCallback(
    async (verificationCode: string) => {
      if (verificationInProgress.current || verificationCode.length !== 6) {
        return;
      }

      verificationInProgress.current = true;
      stopOtpAutofill();
      setLoading(true);
      setError("");
      Keyboard.dismiss();

      try {
        const { user } = await api.verifyOtp(normalizedPhone, verificationCode);

        if (!user.isProfileCompleted) {
          router.replace({
            pathname: "/(auth)/basic-details",
            params: {
              phone: normalizedPhone,
              ...(branchId ? { branchId } : {}),
              ...(favoriteItemId ? { favoriteItemId } : {}),
              ...(continueToCart ? { continueToCart } : {}),
              ...(cartMode ? { cartMode } : {}),
            },
          });
        } else {
          const managerType =
            user.role.toLowerCase() === "manager"
              ? (isKnownManagerType(user.managerType)
                  ? user.managerType
                  : null) ||
                (await managerProfileApi.getProfile()).manager.managerType
              : user.managerType;
          const destination = getAuthDestination(user.role, managerType);
          const isCustomerDestination = destination === "/(home)/(tabs)";
          const returnToCart =
            continueToCart === "true" && isCustomerDestination;
          const navigateToDestination = async () => {
            if (returnToCart) {
              let hasSavedAddresses = true;
              try {
                hasSavedAddresses = (await api.getAddresses(true)).length > 0;
              } catch (addressError) {
                console.warn(
                  "Unable to check saved addresses before returning to the cart.",
                  addressError,
                );
              }

              if (!hasSavedAddresses) {
                router.replace({
                  pathname: "/(home)/(tabs)/profile/address-form",
                  params: {
                    source: "current",
                    continueToCart: "true",
                    ...(cartMode ? { cartMode } : {}),
                    ...(branchId ? { branchId } : {}),
                  },
                });
                return;
              }

              router.replace({
                pathname: "/(home)/delivery-cart",
                params: {
                  isGuest: "false",
                  chooseAddress: "true",
                  ...(cartMode ? { cartMode } : {}),
                  ...(branchId ? { branchId } : {}),
                },
              });
              return;
            }

            router.replace({
              pathname: destination,
              params: {
                phone: normalizedPhone,
                ...(branchId ? { branchId } : {}),
                ...(isCustomerDestination ? { isGuest: "false" } : {}),
              },
            });
          };

          if (
            favoriteItemId &&
            destination === "/(home)/(tabs)"
          ) {
            try {
              await addFavoriteIfMissing(favoriteItemId);
            } catch (favoriteError) {
              Alert.alert(
                "Unable to save favorite",
                favoriteError instanceof Error
                  ? favoriteError.message
                  : "You are signed in, but this item could not be added to favorites.",
                [{ text: "Continue", onPress: navigateToDestination }],
              );
              return;
            }
          }

          navigateToDestination();
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Invalid code. Please try again.",
        );
        setTimeout(() => inputRef.current?.focus(), 100);
      } finally {
        verificationInProgress.current = false;
        setLoading(false);
      }
    },
    [
      branchId,
      cartMode,
      continueToCart,
      favoriteItemId,
      normalizedPhone,
      router,
    ],
  );

  useEffect(() => {
    try {
      startOtpAutofill();
    } catch (error) {
      console.warn("Automatic SMS OTP reading is unavailable.", error);
    }

    const unsubscribe = subscribeToOtpAutofill((otp) => {
      setCode(otp);
      setError("");
      void handleVerifyCode(otp);
    });

    return () => {
      unsubscribe();
      stopOtpAutofill();
    };
  }, [handleVerifyCode]);

  useEffect(() => {
    if (resendSeconds === 0) {
      return;
    }

    const timer = setTimeout(() => {
      setResendSeconds((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [resendSeconds]);

  const handleResendCode = async () => {
    if (resending || loading || resendSeconds > 0) {
      return;
    }

    setResending(true);
    setError("");
    try {
      try {
        startOtpAutofill(true);
      } catch (error) {
        console.warn("Automatic SMS OTP reading is unavailable.", error);
      }
      const result = await api.resendOtp(normalizedPhone);
      setCode("");
      setResendSeconds(result.resendAvailableInSeconds);
      inputRef.current?.focus();
    } catch (err) {
      stopOtpAutofill();
      setError(
        err instanceof Error
          ? err.message
          : "Failed to resend OTP. Please try again.",
      );
    } finally {
      setResending(false);
    }
  };

  const goBackSafe = useCallback(() => {
    if (verificationInProgress.current) {
      return;
    }

    Keyboard.dismiss();
    router.back();
  }, [router]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        void goBackSafe();
        return true;
      },
    );

    return () => subscription.remove();
  }, [goBackSafe]);

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: theme.bg }}>
      <StatusBar style={theme.isDark ? "light" : "dark"} />
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
        >
          <Animated.View
            layout={Layout.springify()}
            className="flex-1 px-6 pt-4 pb-6"
          >
            <View className="flex-none">
              <View className="flex-row items-center mb-8">
                <Pressable
                  onPress={goBackSafe}
                  className="p-2 -ml-2"
                  hitSlop={20}
                >
                  <Text className="text-2xl" style={{ color: theme.text }}>
                    ←
                  </Text>
                </Pressable>
              </View>
              <View className="mb-8">
                <Text
                  className="text-2xl font-bold mb-2"
                  style={{ color: theme.text }}
                >
                  Verify your number
                </Text>
                <Text className="text-sm" style={{ color: theme.muted }}>
                  Enter the 6-digit code we sent to{"\n"}
                  <Text className="font-bold" style={{ color: theme.text }}>
                    {normalizedPhone}
                  </Text>
                </Text>
              </View>
              <View className="min-h-[24px] mb-2 justify-center">
                {error ? (
                  <Animated.View
                    entering={FadeIn.duration(200)}
                    exiting={FadeOut.duration(150)}
                  >
                    <Text
                      className="text-sm font-medium"
                      style={{ color: theme.danger }}
                    >
                      {error}
                    </Text>
                  </Animated.View>
                ) : null}
              </View>
              <Pressable
                onPress={() => inputRef.current?.focus()}
                className="relative flex-row justify-between w-full mb-8"
              >
                {[0, 1, 2, 3, 4, 5].map((index) => {
                  const digit = code[index] || "";
                  const isActive = code.length === index;
                  return (
                    <View
                      key={index}
                      className="w-12 h-14 rounded-xl items-center justify-center border-2"
                      style={{
                        backgroundColor: theme.card,
                        borderColor: isActive ? theme.primary : theme.border,
                      }}
                    >
                      <Text
                        className="text-2xl font-bold"
                        style={{ color: theme.text }}
                      >
                        {digit}
                      </Text>
                    </View>
                  );
                })}
                <TextInput
                  ref={inputRef}
                  value={code}
                  onChangeText={(text) => {
                    const num = text.replace(/[^0-9]/g, "");
                    setCode(num);
                    setError("");
                    if (num.length === 6) {
                      handleVerifyCode(num);
                    }
                  }}
                  keyboardType="number-pad"
                  maxLength={6}
                  autoComplete={
                    Platform.OS === "android" ? "sms-otp" : "one-time-code"
                  }
                  caretHidden={true}
                  className="absolute w-full h-full opacity-0"
                />
              </Pressable>
              <Button
                title="Verify & Continue"
                onPress={() => handleVerifyCode(code)}
                loading={loading}
                disabled={code.length !== 6}
                className="py-3.5"
              />
              <View className="items-center mt-6">
                <Pressable
                  onPress={handleResendCode}
                  disabled={resending || loading || resendSeconds > 0}
                  className="px-4 py-2"
                >
                  <Text
                    className="text-sm font-semibold"
                    style={{
                      color:
                        resending || loading || resendSeconds > 0
                          ? theme.muted
                          : theme.primary,
                    }}
                  >
                    {resending
                      ? "Sending..."
                      : resendSeconds > 0
                        ? `Resend in ${resendSeconds}s`
                        : "Didn't receive the code? Resend"}
                  </Text>
                </Pressable>
              </View>
            </View>
            <View className="flex-1" />
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
