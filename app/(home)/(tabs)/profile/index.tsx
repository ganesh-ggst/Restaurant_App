import {
  type Href,
  useFocusEffect,
  useRouter,
} from "expo-router";
import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import {
  Bell,
  CheckCircle2,
  ChevronRight,
  FileText,
  Globe,
  HelpCircle,
  LogOut,
  MapPin,
  MessageSquare,
  Moon,
  Palette,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  UserRound,
  UserRoundPen,
  X,
} from "lucide-react-native";
import { useColorScheme } from "nativewind";
import { type ComponentRef, useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  Platform,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { useProfile } from "../../../../components/profile/ProfileContext";
import { formatProfilePhone } from "../../../../components/profile/ProfileUi";
import { useOrderMode } from "../../../../contexts/HomeContext";
import { useAppTheme } from "../../../../hooks/useAppTheme";
import { api } from "../../../../services/api";
import { clearPersistentCache } from "../../../../services/api/persistent-cache";
import { saveThemePreference } from "../../../../services/theme-preference";

const themeOptions = [
  { label: "Light Mode", value: "light", icon: Sun },
  { label: "Dark Mode", value: "dark", icon: Moon },
  { label: "System Default", value: "system", icon: Smartphone },
] as const;

interface ProfileLink {
  title: string;
  route?: Href;
  icon: typeof UserRound;
  onPress?: () => void;
  disabled?: boolean;
  destructive?: boolean;
}

export default function ProfileScreen() {
  const router = useRouter();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { colorScheme, setColorScheme } = useColorScheme();
  const { user, error, reloadProfile, clearUser } = useProfile();
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState("");
  const profileScrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const {
    mode,
    carts,
    dineInCartState,
    isGuest: guestSession,
  } = useOrderMode();
  const isGuestUser = guestSession && !user;
  const cartItems = (carts?.[mode] || []).reduce(
    (total: number, item: { quantity: number }) => total + item.quantity,
    0,
  );
  const cartButtonVisible =
    cartItems > 0 || (mode === "Dine-in" && dineInCartState !== "idle");

  const handleComingSoon = (featureName: string) => {
    Alert.alert(
      "Coming Soon",
      `${featureName} is currently under development.`,
    );
  };

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await reloadProfile(true);
    } finally {
      setRefreshing(false);
    }
  }, [reloadProfile]);

  const selectTheme = async (value: (typeof themeOptions)[number]["value"]) => {
    try {
      await saveThemePreference(value);
      setColorScheme(value);
      setShowThemeModal(false);
    } catch (themeError) {
      Alert.alert(
        "Unable to Save Theme",
        themeError instanceof Error
          ? themeError.message
          : "Please try selecting your theme again.",
      );
    }
  };

  const clearCachedData = () => {
    Alert.alert(
      "Clear cached data",
      "Locally saved menus, offers, profile data, and images will be removed. They will load again when needed.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear",
          style: "destructive",
          onPress: () => {
            void (async () => {
              await clearPersistentCache();
              if (Platform.OS !== "web") {
                await Image.clearDiskCache();
                await Image.clearMemoryCache();
              }
            })().catch((error: unknown) => {
              Alert.alert(
                "Unable to Clear Cached Data",
                error instanceof Error ? error.message : "Please try again.",
              );
            });
          },
        },
      ],
    );
  };

  const settingsGroups: ProfileLink[][] = [
    [
      {
        title: "Personal Info",
        route: "/(home)/(tabs)/profile/personal-info",
        icon: UserRoundPen,
      },
      {
        title: "Manage Addresses",
        route: "/(home)/(tabs)/profile/addresses",
        icon: MapPin,
      },
      {
        title: "Security",
        route: "/(home)/(tabs)/profile/security",
        icon: ShieldCheck,
      },
      {
        title: "Notifications",
        route: "/(home)/(tabs)/profile/notifications",
        icon: Bell,
      },
    ],
    [
      {
        title: "Theme & Appearance",
        icon: Palette,
        onPress: () => setShowThemeModal(true),
      },
      {
        title: "Language",
        icon: Globe,
        onPress: () => handleComingSoon("Language Selection"),
      },
      {
        title: "Clear cached data",
        icon: Trash2,
        onPress: clearCachedData,
      },
    ],
    [
      {
        title: "Help Center",
        icon: HelpCircle,
        onPress: () => handleComingSoon("Help Center"),
      },
      {
        title: "Contact Support",
        icon: MessageSquare,
        onPress: () => handleComingSoon("Contact Support"),
      },
      {
        title: "Privacy Policy",
        icon: FileText,
        onPress: () => handleComingSoon("Privacy Policy"),
      },
    ],
    [
      {
        title: deletingAccount ? "Deleting Account..." : "Delete Account",
        icon: Trash2,
        onPress: () => handleDeleteAccount(),
        disabled: deletingAccount,
        destructive: true,
      },
    ],
  ];
  const visibleSettingsGroups = isGuestUser
    ? settingsGroups.slice(1, -1)
    : settingsGroups;

  const handleSignUp = async () => {
    try {
      await api.clearLocalSession();
      clearUser();
      router.replace("/(auth)/login");
    } catch (sessionError) {
      Alert.alert(
        "Unable to Sign Up",
        sessionError instanceof Error
          ? sessionError.message
          : "Please try again.",
      );
    }
  };

  const handleLogout = () => {
    Alert.alert("Sign Out", "Are you sure you want to sign out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        style: "destructive",
        onPress: async () => {
          try {
            await api.logout();
            clearUser();
            router.replace("/(auth)/login");
          } catch (logoutError) {
            Alert.alert(
              "Sign Out Failed",
              logoutError instanceof Error
                ? logoutError.message
                : "Unable to clear your saved session.",
            );
            clearUser();
            router.replace("/(auth)/login");
          }
        },
      },
    ]);
  };

  const handleDeleteAccount = () => {
    if (deletingAccount) return;

    Alert.alert(
      "Delete Account?",
      "This permanently deletes your account and associated data. This action cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Account",
          style: "destructive",
          onPress: () => {
            void (async () => {
              setDeletingAccount(true);
              try {
                await api.deleteMyAccount();
                clearUser();
                router.replace("/(auth)/login");
              } catch (deleteError) {
                Alert.alert(
                  "Unable to Delete Account",
                  deleteError instanceof Error
                    ? deleteError.message
                    : "Please try again.",
                );
              } finally {
                setDeletingAccount(false);
              }
            })();
          },
        },
      ],
    );
  };

  const displayName = user
    ? `${user.firstName} ${user.lastName}`.trim() || "Your Profile"
    : isGuestUser
      ? "Guest Account"
      : "Your Profile";
  const displayPhone = user?.phone
    ? formatProfilePhone(user.phone)
    : "";

  useEffect(() => {
    if (isGuestUser) return;
    if (!/invalid access token|authentication session has ended/i.test(error)) {
      return;
    }

    let isActive = true;
    const returnToSignIn = async () => {
      try {
        await api.clearLocalSession();
      } catch (clearError) {
        if (isActive) {
          Alert.alert(
            "Sign In Required",
            clearError instanceof Error
              ? clearError.message
              : "Your session has ended. Please sign in again.",
          );
        }
      } finally {
        if (isActive) {
          clearUser();
          router.replace("/(auth)/login");
        }
      }
    };

    void returnToSignIn();
    return () => {
      isActive = false;
    };
  }, [clearUser, error, isGuestUser, router]);

  useFocusEffect(
    useCallback(() => {
      profileScrollRef.current?.scrollTo({ y: 0, animated: false });
      setFailedAvatarUrl("");
      void reloadProfile();
    }, [reloadProfile]),
  );

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: theme.bg }}>
      <StatusBar style={theme.isDark ? "light" : "dark"} />
      <ScrollView
        ref={profileScrollRef}
        contentContainerStyle={{
          flexGrow: 1,
          paddingBottom: insets.bottom + (cartButtonVisible ? 230 : 150),
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <View className="items-center px-6 pt-8 pb-10">
          <View
            className="w-24 h-24 rounded-full items-center justify-center mb-5 border-2 overflow-hidden"
            style={{ backgroundColor: theme.card, borderColor: theme.primary }}
          >
            {user?.avatarUrl && failedAvatarUrl !== user.avatarUrl ? (
              <Image
                source={{ uri: user.avatarUrl }}
                style={{ width: "100%", height: "100%" }}
                contentFit="cover"
                cachePolicy="disk"
                onError={() => setFailedAvatarUrl(user.avatarUrl)}
              />
            ) : (
              <UserRound size={40} color={theme.primary} strokeWidth={1.5} />
            )}
          </View>
          <Text
            className="text-2xl font-black mb-1"
            style={{ color: theme.text }}
          >
            {user || isGuestUser ? displayName : " "}
          </Text>
          <Text
            className="text-sm font-semibold tracking-wide"
            style={{ color: theme.muted }}
          >
            {user || isGuestUser ? displayPhone : " "}
          </Text>
        </View>

        {!isGuestUser && error ? (
          <View
            className="mx-5 mb-5 rounded-2xl border p-4"
            style={{ backgroundColor: theme.card, borderColor: theme.border }}
          >
            <Text className="mb-3" style={{ color: theme.danger }}>
              {error}
            </Text>
            <Pressable onPress={() => void reloadProfile()}>
              <Text className="font-bold" style={{ color: theme.primary }}>
                Try Again
              </Text>
            </Pressable>
          </View>
        ) : null}

        {isGuestUser ? (
          <View
            className="mx-5 mb-6 rounded-3xl border p-5"
            style={{ backgroundColor: theme.card, borderColor: theme.border }}
          >
            <View className="mb-4 flex-row items-center gap-3">
              <UserRound size={22} color={theme.primary} />
              <View className="flex-1">
                <Text
                  className="text-base font-bold"
                  style={{ color: theme.text }}
                >
                  Browsing as a guest
                </Text>
                <Text className="mt-1 text-sm" style={{ color: theme.muted }}>
                  Sign up to access your personal profile and saved addresses.
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => void handleSignUp()}
              className="flex-row items-center justify-center gap-2 rounded-xl p-3"
              style={{ backgroundColor: theme.primary }}
            >
              <UserRoundPen size={18} color={theme.primaryForeground} />
              <Text
                className="text-base font-bold"
                style={{ color: theme.primaryForeground }}
              >
                Sign Up
              </Text>
            </Pressable>
          </View>
        ) : null}

        {visibleSettingsGroups.map((group, groupIndex) => (
          <View
            key={groupIndex}
            className="mx-5 mb-6 rounded-3xl border px-4 py-2"
            style={{ backgroundColor: theme.card, borderColor: theme.border }}
          >
            {group.map(
              (
                {
                  title,
                  route,
                  icon: Icon,
                  onPress,
                  disabled,
                  destructive,
                },
                index,
              ) => (
                <Pressable
                  key={title}
                  onPress={() => (route ? router.push(route) : onPress?.())}
                  disabled={disabled}
                  className={`flex-row items-center justify-between py-4 ${
                    index < group.length - 1 ? "border-b" : ""
                  }`}
                  style={{ borderBottomColor: theme.border }}
                >
                  <View className="flex-row items-center gap-4">
                    <Icon
                      size={22}
                      color={destructive ? theme.danger : theme.primary}
                      strokeWidth={2}
                    />
                    <Text
                      className="text-base font-semibold"
                      style={{
                        color: destructive ? theme.danger : theme.text,
                      }}
                    >
                      {title}
                    </Text>
                  </View>
                  <ChevronRight
                    size={20}
                    color={destructive ? theme.danger : theme.muted}
                    strokeWidth={2}
                  />
                </Pressable>
              ),
            )}
          </View>
        ))}

        {!isGuestUser ? (
          <Pressable
            onPress={handleLogout}
            className="mx-5 mt-2 flex-row items-center justify-center gap-3 rounded-2xl border p-4"
            style={{
              backgroundColor: theme.dangerBg,
              borderColor: theme.danger,
            }}
          >
            <LogOut size={20} color={theme.danger} strokeWidth={2.5} />
            <Text
              className="text-base font-bold"
              style={{ color: theme.danger }}
            >
              Sign Out
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <Modal
        visible={showThemeModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowThemeModal(false)}
      >
        <View className="flex-1 justify-end bg-black/60">
          <Pressable
            className="flex-1"
            onPress={() => setShowThemeModal(false)}
            accessibilityLabel="Close theme options"
          />
          <View
            className="rounded-t-[32px] p-6"
            style={{
              backgroundColor: theme.bg,
              maxHeight: "80%",
              paddingBottom: Math.max(insets.bottom, 24),
            }}
          >
            <View className="mb-6 flex-row items-center justify-between">
              <Text
                className="text-xl font-black tracking-tight"
                style={{ color: theme.text }}
              >
                Choose Theme
              </Text>
              <Pressable
                onPress={() => setShowThemeModal(false)}
                className="p-2"
                hitSlop={15}
              >
                <X size={24} color={theme.text} />
              </Pressable>
            </View>
            {themeOptions.map(({ label, value, icon: Icon }) => {
              const selected = (colorScheme ?? "system") === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => void selectTheme(value)}
                  className="mb-3 flex-row items-center rounded-2xl border p-4"
                  style={{
                    backgroundColor: theme.card,
                    borderColor: selected ? theme.primary : theme.border,
                  }}
                >
                  <Icon
                    size={24}
                    color={selected ? theme.primary : theme.muted}
                  />
                  <View className="ml-4 flex-1">
                    <Text
                      className="text-base font-bold"
                      style={{ color: theme.text }}
                    >
                      {label}
                    </Text>
                  </View>
                  {selected ? (
                    <CheckCircle2 size={24} color={theme.primary} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
