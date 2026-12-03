import { useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import Animated, { Layout } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Input } from "../../components/ui/Input";
import { useAppTheme } from "../../hooks/useAppTheme";
import { api } from "../../services/api";
import { managerProfileApi } from "../../services/api/manager-profile";
import { addFavoriteIfMissing } from "../../services/customer-favorites";
import {
  getAuthDestination,
  isKnownManagerType,
} from "../../services/authRouting";

export default function BasicDetailsScreen() {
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

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSaveDetails = async () => {
    Keyboard.dismiss();
    setError("");
    setLoading(true);

    try {
      const result = await api.completeProfile(
        firstName.trim(),
        lastName.trim(),
      );
      const managerType =
        result.user.role.toLowerCase() === "manager"
          ? (isKnownManagerType(result.user.managerType)
              ? result.user.managerType
              : null) ||
            (await managerProfileApi.getProfile()).manager.managerType
          : result.user.managerType;

      const destination = getAuthDestination(result.user.role, managerType);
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
            phone,
            ...(branchId ? { branchId } : {}),
            ...(isCustomerDestination ? { isGuest: "false" } : {}),
          },
        });
      };

      if (favoriteItemId && destination === "/(home)/(tabs)") {
        try {
          await addFavoriteIfMissing(favoriteItemId);
        } catch (favoriteError) {
          Alert.alert(
            "Unable to save favorite",
            favoriteError instanceof Error
              ? favoriteError.message
              : "Your profile is complete, but this item could not be added to favorites.",
            [{ text: "Continue", onPress: navigateToDestination }],
          );
          return;
        }
      }

      navigateToDestination();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Failed to save your profile. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleAbandonSignup = () => {
    Alert.alert("Cancel signup?", "Your incomplete signup will be deleted.", [
      { text: "Keep signing up", style: "cancel" },
      {
        text: "Cancel signup",
        style: "destructive",
        onPress: async () => {
          setError("");
          setLoading(true);
          try {
            await api.abandonSignup();
            router.replace("/(auth)/login" as any);
          } catch (abandonError) {
            setError(
              abandonError instanceof Error
                ? abandonError.message
                : "Failed to cancel signup. Please try again.",
            );
          } finally {
            setLoading(false);
          }
        },
      },
    ]);
  };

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
            className="flex-grow px-6 pt-4 pb-6"
          >
            <View className="flex-row items-center mb-8">
              <Pressable
                onPress={() => router.back()}
                className="p-2 -ml-2"
                hitSlop={20}
              >
                <Text className="text-2xl" style={{ color: theme.text }}>
                  ←
                </Text>
              </Pressable>
            </View>

            <View className="mb-6">
              <Text
                className="text-2xl font-bold mb-2"
                style={{ color: theme.text }}
              >
                Complete your profile
              </Text>
              <Text className="text-sm" style={{ color: theme.muted }}>
                Just a few details to get you started with {"\n"}
                <Text className="font-bold" style={{ color: theme.text }}>
                  {phone}
                </Text>
              </Text>
            </View>

            <Card variant="default" className="p-3">
              {error ? (
                <Text
                  className="mb-3 text-sm font-medium"
                  style={{ color: theme.danger }}
                >
                  {error}
                </Text>
              ) : null}
              <View className="mb-4">
                <Input
                  placeholder="First Name"
                  value={firstName}
                  onChangeText={setFirstName}
                  autoFocus={true}
                  autoCapitalize="words"
                />
              </View>

              <View className="mb-6">
                <Input
                  placeholder="Last Name"
                  value={lastName}
                  onChangeText={setLastName}
                  autoCapitalize="words"
                />
              </View>

              <Button
                title="Save & Continue"
                onPress={handleSaveDetails}
                loading={loading}
                disabled={!firstName.trim() || !lastName.trim()}
                className="py-2.5"
              />
            </Card>
            <Pressable
              onPress={handleAbandonSignup}
              disabled={loading}
              className="mt-5 self-center px-4 py-2"
            >
              <Text
                className="text-sm font-semibold"
                style={{ color: theme.danger }}
              >
                Cancel signup
              </Text>
            </Pressable>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
