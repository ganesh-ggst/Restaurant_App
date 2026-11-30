import { LinearGradient } from "expo-linear-gradient";
import {
  CheckCircle2,
  Drumstick,
  Heart,
  Leaf,
  Minus,
  Plus,
  Star,
  X,
} from "lucide-react-native";
import { memo, useEffect, useMemo, useState } from "react";
import {
  Animated as NativeAnimated,
  Alert,
  Dimensions,
  Easing,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFavorites } from "../../contexts/HomeContext";
import { useAppTheme } from "../../hooks/useAppTheme";
import type {
  CustomerCustomizationSelection,
  CustomerMenuItem,
} from "../../services/api/customer";
import {
  formatCustomTag,
  getRandomCustomTagIcon,
} from "../../utils/menu-tags";

const { width, height: screenHeight } = Dimensions.get("window");
const EMPTY_CUSTOMIZATION_GROUPS: NonNullable<
  CustomerMenuItem["customizationGroups"]
> = [];

const hasImageUri = (uri: unknown): uri is string =>
  typeof uri === "string" && uri.trim().length > 0;

interface TagTickerProps {
  label: string;
  bottom: number;
}

function TagTicker({ label, bottom }: TagTickerProps) {
  const [viewportWidth, setViewportWidth] = useState(0);
  const [textWidth, setTextWidth] = useState(0);
  const [translateX] = useState(() => new NativeAnimated.Value(0));
  const isOverflowing = textWidth > viewportWidth && viewportWidth > 0;
  const repeatedDistance = textWidth + 24;

  useEffect(() => {
    if (!isOverflowing) return;

    translateX.setValue(0);
    const animation = NativeAnimated.loop(
      NativeAnimated.timing(translateX, {
        toValue: -repeatedDistance,
        duration: Math.max(4000, repeatedDistance * 30),
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    animation.start();

    return () => animation.stop();
  }, [isOverflowing, repeatedDistance, translateX]);

  return (
    <View
      onLayout={(event) => setViewportWidth(event.nativeEvent.layout.width)}
      className="absolute left-3 overflow-hidden"
      style={{ bottom, width: "76%" }}
    >
      <NativeAnimated.View
        style={[
          { flexDirection: "row", alignSelf: "flex-start" },
          { transform: [{ translateX }] },
        ]}
      >
        {[0, ...(isOverflowing ? [1] : [])].map((copy) => (
          <ScrollView
            key={copy}
            horizontal
            scrollEnabled={false}
            showsHorizontalScrollIndicator={false}
            onContentSizeChange={
              copy === 0 ? (contentWidth) => setTextWidth(contentWidth) : undefined
            }
            className={copy > 0 ? "ml-6" : ""}
            style={{
              width: textWidth || undefined,
              flexGrow: 0,
              flexShrink: 0,
            }}
          >
            <Text
              numberOfLines={1}
              className="text-sm font-black tracking-tight text-white"
              style={{ flexShrink: 0 }}
            >
              {label.toUpperCase()}
            </Text>
          </ScrollView>
        ))}
      </NativeAnimated.View>
    </View>
  );
}

interface FoodCardProps {
  item: any;
  widthOverride?: number;
  cartQuantity?: number;
  cartItems?: FoodCardCartLine[];
  allCartItems?: FoodCardCartLine[];
  onAddToCart?: (
    qty: number,
    addons: CustomerCustomizationSelection[],
    total: number,
  ) => Promise<boolean> | boolean | void;
  onAddCartItem?: (
    menuItem: FoodCardCartLine,
    qty: number,
    addons: CustomerCustomizationSelection[],
    total: number,
  ) => Promise<boolean> | boolean | void;
  onDecrement?: (
    cartItemId?: string,
  ) => Promise<boolean> | boolean | void;
  onDecrementCartItem?: (
    itemId: string,
    cartItemId?: string,
  ) => Promise<boolean> | boolean | void;
  onReplaceCartItem?: (
    cartItem: FoodCardCartLine,
    quantity: number,
    addons: CustomerCustomizationSelection[],
    total: number,
  ) => Promise<boolean>;
}

export interface FoodCardCartLine {
  id?: string;
  cartItemId?: string;
  name?: string;
  image?: string;
  isAvailable?: boolean;
  availableQuantity?: number | null;
  quantity: number;
  addons?: CustomerCustomizationSelection[];
  total?: number;
  customizationDetails?: {
    groupName?: string;
    name: string;
    price?: number;
  }[];
  pendingSync?: boolean;
}

function FoodCard({
  item,
  widthOverride,
  cartQuantity = 0,
  cartItems = [],
  allCartItems = [],
  onAddToCart,
  onAddCartItem,
  onDecrement,
  onDecrementCartItem,
  onReplaceCartItem,
}: FoodCardProps) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { favorites, toggleFavorite } = useFavorites();

  const [showDetails, setShowDetails] = useState(false);
  const [showCartVariants, setShowCartVariants] = useState(false);
  const [variantSheetMode, setVariantSheetMode] = useState<"add" | "remove">(
    "add",
  );
  const [editingCartItem, setEditingCartItem] =
    useState<FoodCardCartLine | null>(null);
  const [isSavingCustomization, setIsSavingCustomization] = useState(false);
  const [fallbackCustomTagIcon] = useState(getRandomCustomTagIcon);

  const [customQty, setCustomQty] = useState(1);
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const availableQuantity = Number(item.availableQuantity);
  const hasInventoryCount =
    item.availableQuantity !== null &&
    item.availableQuantity !== undefined &&
    Number.isFinite(availableQuantity);
  const maxAddableQuantity = hasInventoryCount
    ? Math.max(
        0,
        Math.floor(availableQuantity) -
          cartQuantity +
          (editingCartItem?.quantity || 0),
      )
    : Number.POSITIVE_INFINITY;
  const isItemAvailable =
    item.isAvailable === true && (!hasInventoryCount || availableQuantity > 0);

  const customizationGroups =
    item.customizationGroups || EMPTY_CUSTOMIZATION_GROUPS;
  const customizationOptions = useMemo(
    () =>
      customizationGroups.flatMap(
        (group: any, groupIndex: number) =>
          (group.options || [])
            .filter((option: any) => option.isAvailable)
            .map((option: any, optionIndex: number) => ({
              ...option,
              group,
              key:
                option._id ||
                `${group._id || group.name}-${option.name}-${groupIndex}-${optionIndex}`,
            })),
      ),
    [customizationGroups],
  );

  const [activeImageIndex, setActiveImageIndex] = useState(0);

  const galleryImages = useMemo(
    () =>
      (
        item.gallery && item.gallery.length > 0 ? item.gallery : [item.image]
      ).filter(hasImageUri),
    [item.gallery, item.image],
  );
  const customTag =
    typeof item.customTag === "string" ? item.customTag.trim() : "";
  const customTagLabel = formatCustomTag(customTag, fallbackCustomTagIcon);
  const marketingTag =
    (typeof item.marketingTag === "string" && item.marketingTag.trim()) ||
    (typeof item.offer === "string" ? item.offer.trim() : "");
  const normalizedMarketingTag = marketingTag
    .toLowerCase()
    .replace(/[⭐🔥]/g, "")
    .replace(/[_\s-]+/g, "");
  const marketingDisplayTag =
    normalizedMarketingTag === "bestseller"
      ? "⭐ Bestseller"
      : normalizedMarketingTag === "hot"
        ? "🔥 Hot"
        : marketingTag;
  const offerTag =
    (item.customTagEnabled && customTagLabel) ||
    (normalizedMarketingTag === "autodiscount"
      ? typeof item.discountLabel === "string"
        ? item.discountLabel.trim()
        : ""
      : normalizedMarketingTag === "none"
        ? ""
        : marketingDisplayTag);

  const isFav = favorites?.includes(item.id);

  const heartScale = useSharedValue(1);

  const animatedHeartStyle = useAnimatedStyle(() => ({
    transform: [{ scale: heartScale.value }],
  }));

  const handleHeartPress = (e: any) => {
    e.stopPropagation();
    toggleFavorite(item.id);
    heartScale.value = withSequence(
      withSpring(1.4, { damping: 10 }),
      withSpring(1, { damping: 10 }),
    );
  };

  const handleCardPress = () => {
    if (!isItemAvailable) return;
    setEditingCartItem(null);
    setCustomQty(1);
    setSelectedAddons([]);
    setShowDetails(true);
  };

  const handleCloseDetails = () => {
    setShowDetails(false);
    setEditingCartItem(null);
    setActiveImageIndex(0);
  };

  const increaseCustomQty = () => {
    if (customQty >= maxAddableQuantity) {
      Alert.alert(
        "Stock limit reached",
        `You can add up to ${maxAddableQuantity} item${maxAddableQuantity === 1 ? "" : "s"}.`,
      );
      return;
    }
    setCustomQty((quantity) => quantity + 1);
  };

  const toggleAddon = (addon: any) => {
    const isSelected = selectedAddons.includes(addon.key);

    setSelectedAddons((previous) =>
      isSelected
        ? previous.filter((id) => id !== addon.key)
        : [...previous, addon.key],
    );
  };

  const getBasePrice = () =>
    Number(String(item.price).replace(/[^\d.]/g, "")) || 0;
  const handleQuickAdd = () => {
    if (!isItemAvailable || maxAddableQuantity <= 0) return;
    if (cartQuantity > 0 && customizationOptions.length > 0) {
      setVariantSheetMode("add");
      setShowCartVariants(true);
      return;
    }
    if (customizationOptions.length > 0) {
      handleCardPress();
      return;
    }
    onAddToCart?.(1, [], getBasePrice());
  };

  const openCustomization = (cartItem?: FoodCardCartLine) => {
    const selectedOptionKeys = cartItem
      ? customizationOptions
          .filter((option: any) =>
            (cartItem.addons || []).some(
              (selection) =>
                selection.groupId === option.group._id &&
                option._id &&
                selection.optionIds.includes(option._id),
            ),
          )
          .map((option: any) => option.key)
      : [];
    setEditingCartItem(cartItem || null);
    setCustomQty(cartItem?.quantity || 1);
    setSelectedAddons(selectedOptionKeys);
    setShowCartVariants(false);
    setShowDetails(true);
  };

  const visibleCartItems: FoodCardCartLine[] =
    cartItems.length > 0
      ? cartItems
      : cartQuantity > 0
        ? [
            {
              quantity: cartQuantity,
              addons: [],
              total: getBasePrice() * cartQuantity,
            },
          ]
        : [];
  const variantCartItems =
    allCartItems.length > 0 ? allCartItems : visibleCartItems;
  const getCartItemLabel = (cartItem: FoodCardCartLine) => {
    const names = (cartItem.customizationDetails || [])
      .map((customization) => customization.name)
      .filter(Boolean);
    return names.length > 0 ? names.join(", ") : "Regular";
  };
  const getCartItemAddableQuantity = (cartItem: FoodCardCartLine) => {
    if (!cartItem.id || String(cartItem.id) === String(item.id)) {
      return maxAddableQuantity;
    }

    const availableQuantity = Number(cartItem.availableQuantity);
    const hasInventoryCount =
      cartItem.availableQuantity !== null &&
      cartItem.availableQuantity !== undefined &&
      Number.isFinite(availableQuantity);
    if (!hasInventoryCount) return cartItem.isAvailable === false ? 0 : Infinity;

    const quantityInCart = allCartItems
      .filter((line) => String(line.id) === String(cartItem.id))
      .reduce((sum, line) => sum + line.quantity, 0);
    return Math.max(0, Math.floor(availableQuantity) - quantityInCart);
  };
  const addCartVariant = (cartItem: FoodCardCartLine) => {
    const addableQuantity = getCartItemAddableQuantity(cartItem);
    if (addableQuantity <= 0) {
      Alert.alert(
        "Stock limit reached",
        `There is no remaining stock for ${cartItem.name || item.name}.`,
      );
      return;
    }

    const total = Number(cartItem.total);
    const unitTotal =
      Number.isFinite(total) && cartItem.quantity > 0
        ? total / cartItem.quantity
        : getBasePrice();
    if (String(cartItem.id || item.id) === String(item.id)) {
      void onAddToCart?.(1, cartItem.addons || [], unitTotal);
      return;
    }
    void onAddCartItem?.(cartItem, 1, cartItem.addons || [], unitTotal);
  };
  const compareAtPrice = Number(item.compareAtPrice);
  const hasOfferPrice =
    Number.isFinite(compareAtPrice) && compareAtPrice > getBasePrice();
  const renderPrice = (className: string, containerClassName = "") => (
    <View
      className={`flex-col items-start ${containerClassName}`}
      style={{ minWidth: 0 }}
    >
      {hasOfferPrice && (
        <Text
          className="text-[10px] font-bold"
          style={{ color: theme.muted, textDecorationLine: "line-through" }}
          numberOfLines={1}
        >
          ₹{compareAtPrice}
        </Text>
      )}
      <Text
        className={`${className} shrink-0`}
        style={{ color: theme.text }}
        numberOfLines={1}
      >
        {item.price}
      </Text>
    </View>
  );

  const calculateTotal = () => {
    const base = getBasePrice();
    const addonsCost = selectedAddons.reduce((sum, id) => {
      const addon = customizationOptions.find(
        (option: any) => option.key === id,
      );
      return sum + (addon ? addon.price : 0);
    }, 0);
    return (base + addonsCost) * customQty;
  };

  const getSelectedCustomizations = (): CustomerCustomizationSelection[] =>
    customizationGroups.flatMap((group: any) => {
      const options = customizationOptions
        .filter(
          (option: any) =>
            option.group === group && selectedAddons.includes(option.key),
        )
        .map((option: any) => option._id)
        .filter(
          (optionId: unknown): optionId is string =>
            typeof optionId === "string" && optionId.length > 0,
        );
      return options.length > 0
        ? [{ groupId: group._id, optionIds: options }]
        : [];
    });

  const handleAddCustomizedItem = async () => {
    if (customQty > maxAddableQuantity) {
      Alert.alert(
        "Stock limit reached",
        maxAddableQuantity > 0
          ? `You can add up to ${maxAddableQuantity} item${maxAddableQuantity === 1 ? "" : "s"}.`
          : "There is no remaining stock for this item.",
      );
      return;
    }

    const missingRequiredGroup = customizationGroups.find((group: any) => {
      const selectedCount = customizationOptions.filter(
        (option: any) =>
          option.group === group && selectedAddons.includes(option.key),
      ).length;
      return selectedCount < (group.minSelections || 0);
    });
    if (missingRequiredGroup) {
      Alert.alert(
        "Choose required options",
        `Select at least ${missingRequiredGroup.minSelections} option${missingRequiredGroup.minSelections === 1 ? "" : "s"} for ${missingRequiredGroup.name}.`,
      );
      return;
    }

    const selectedCustomizations = getSelectedCustomizations();
    if (
      selectedCustomizations.some(
        (customization) =>
          !customization.groupId || customization.optionIds.length === 0,
      ) ||
      selectedCustomizations.reduce(
        (count, customization) => count + customization.optionIds.length,
        0,
      ) !== selectedAddons.length
    ) {
      Alert.alert(
        "Unable to add item",
        "One or more selected options are missing API identifiers. Refresh the menu and try again.",
      );
      return;
    }

    setIsSavingCustomization(true);
    try {
      if (editingCartItem) {
        if (!onReplaceCartItem) {
          Alert.alert(
            "Unable to Update Item",
            "Please close this screen and try editing the item again.",
          );
          return;
        }
        const updated = await onReplaceCartItem(
          editingCartItem,
          customQty,
          selectedCustomizations,
          calculateTotal(),
        );
        if (updated) {
          handleCloseDetails();
          setShowCartVariants(true);
        }
        return;
      }

      const added = await onAddToCart?.(
        customQty,
        selectedCustomizations,
        calculateTotal(),
      );
      if (added !== false) handleCloseDetails();
    } finally {
      setIsSavingCustomization(false);
    }
  };

  return (
    <View style={{ width: widthOverride ?? "100%" }} className="relative mb-4">
      <Pressable onPress={handleCardPress} disabled={!isItemAvailable}>
        <View
          style={{ backgroundColor: theme.card, borderColor: theme.border }}
          className="border rounded-[24px] overflow-hidden"
        >
          <View className="relative h-36 w-full">
            {hasImageUri(item.image) ? (
              <Image
                source={{ uri: item.image }}
                className="h-full w-full"
                resizeMode="cover"
                style={{ opacity: isItemAvailable ? 1 : 0.42 }}
              />
            ) : null}
            <LinearGradient
              colors={[
                "transparent",
                "rgba(0, 0, 0, 0.12)",
                "rgba(0, 0, 0, 0.88)",
              ]}
              locations={[0, 0.48, 1]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              pointerEvents="none"
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
              }}
            />
            <View className="absolute top-3 left-3 flex-row items-center rounded-lg bg-white/95 px-1.5 py-1 backdrop-blur-md">
              {item.isVeg ? (
                <Leaf size={14} color="hsl(146, 80%, 40%)" strokeWidth={3} />
              ) : (
                <Drumstick
                  size={14}
                  color="hsl(8, 100%, 65%)"
                  strokeWidth={3}
                />
              )}
            </View>
            <Pressable
              onPress={handleHeartPress}
              className="absolute top-3 right-3 rounded-full bg-black/40 p-2 backdrop-blur-md"
            >
              <Animated.View style={animatedHeartStyle}>
                <Heart
                  size={16}
                  color={isFav ? "#EF4444" : "white"}
                  fill={isFav ? "#EF4444" : "transparent"}
                  strokeWidth={2.5}
                />
              </Animated.View>
            </Pressable>
            {!isItemAvailable && (
              <View
                pointerEvents="none"
                className="absolute inset-x-0 top-1/2 -mt-4 items-center bg-black/70 px-2 py-2"
              >
                <Text className="text-center text-[11px] font-black uppercase tracking-[2px] text-white">
                  Out of stock
                </Text>
              </View>
            )}
            {offerTag && (
              <TagTicker label={offerTag} bottom={12} />
            )}
          </View>

          <View className="p-3.5">
            <Text
              className="text-[15px] font-extrabold"
              style={{ color: theme.text }}
              numberOfLines={1}
            >
              {item.name}
            </Text>
            <View className="mt-1.5 flex-row items-center">
              <Star size={14} color={theme.primary} fill={theme.primary} />
              <Text
                className="ml-1 text-xs font-bold"
                style={{ color: theme.muted }}
                numberOfLines={1}
              >
                {item.rating}
              </Text>
              <Text className="mx-1.5 text-xs" style={{ color: theme.muted }}>
                •
              </Text>
              <Text
                className="text-xs font-semibold"
                style={{ color: theme.muted }}
                numberOfLines={1}
              >
                {item.time}
              </Text>
            </View>

            <View className="mt-4 flex-row items-center">
              {renderPrice("text-lg font-black", "mr-2 flex-1")}

              {cartQuantity > 0 ? (
                <View
                  className="h-10 w-[76px] shrink-0 flex-row items-center justify-between rounded-lg border"
                  style={{
                    backgroundColor: isItemAvailable
                      ? theme.primary
                      : theme.isDark
                        ? "rgba(255,255,255,0.05)"
                        : "rgba(0,0,0,0.04)",
                    borderColor: isItemAvailable ? theme.primary : theme.border,
                  }}
                >
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      if (customizationOptions.length > 0) {
                        setVariantSheetMode("remove");
                        setShowCartVariants(true);
                      } else {
                        onDecrement?.(visibleCartItems[0]?.cartItemId);
                      }
                    }}
                    className="h-full justify-center px-1.5"
                  >
                    <Minus
                      size={16}
                      color={isItemAvailable ? "#fff" : theme.muted}
                      strokeWidth={3}
                    />
                  </Pressable>
                  <Text
                    className="min-w-5 px-1 text-center font-black"
                    style={{ color: isItemAvailable ? "#fff" : theme.muted }}
                  >
                    {cartQuantity}
                  </Text>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      handleQuickAdd();
                    }}
                    className="h-full justify-center px-1.5"
                    disabled={!isItemAvailable || maxAddableQuantity <= 0}
                  >
                    <Plus
                      size={16}
                      color={
                        isItemAvailable && maxAddableQuantity > 0
                          ? "#fff"
                          : theme.muted
                      }
                      strokeWidth={3}
                    />
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    handleQuickAdd();
                  }}
                  className="h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
                  style={{
                    backgroundColor:
                      isItemAvailable && theme.isDark
                        ? "rgba(255,255,255,0.05)"
                        : isItemAvailable
                          ? "rgba(0,0,0,0.03)"
                          : theme.isDark
                            ? "rgba(255,255,255,0.04)"
                            : "rgba(0,0,0,0.04)",
                    borderColor: theme.border,
                  }}
                  disabled={!isItemAvailable || maxAddableQuantity <= 0}
                >
                  <Plus
                    size={20}
                    color={
                      isItemAvailable && maxAddableQuantity > 0
                        ? theme.primary
                        : theme.muted
                    }
                    strokeWidth={3}
                  />
                </Pressable>
              )}
            </View>
          </View>
        </View>
      </Pressable>

      <Modal
        visible={showDetails}
        transparent
        animationType="slide"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={handleCloseDetails}
      >
        <View className="flex-1 justify-end">
          <Pressable
            onPress={handleCloseDetails}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: "rgba(0, 0, 0, 0.4)",
            }}
          />
          <View
            className="relative w-full"
            style={{ height: "82%" }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close item customization"
              onPress={handleCloseDetails}
              className="absolute z-10 h-11 w-11 items-center justify-center rounded-full"
              style={{
                top: -52,
                left: "50%",
                marginLeft: -22,
                backgroundColor: "rgba(25, 25, 25, 0.95)",
                elevation: 8,
              }}
            >
              <X size={24} color="#fff" strokeWidth={2.5} />
            </Pressable>
            <View
              style={{ flex: 1, backgroundColor: theme.bg }}
              className="rounded-t-[32px] overflow-hidden"
            >
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{
                  paddingBottom: 160,
                }}
              >
              <View className="h-[280px] w-full relative">
                <ScrollView
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  onMomentumScrollEnd={(e) => {
                    const newIndex = Math.round(
                      e.nativeEvent.contentOffset.x / width,
                    );
                    setActiveImageIndex(newIndex);
                  }}
                >
                  {galleryImages.map((img: string, idx: number) => (
                    <Image
                      key={idx}
                      source={{ uri: img }}
                      style={{ width }}
                      className="h-[280px]"
                      resizeMode="cover"
                    />
                  ))}
                </ScrollView>
                <View className="absolute bottom-4 inset-x-0 flex-row justify-center pointer-events-none">
                  {galleryImages.map((_: any, idx: number) => (
                    <View
                      key={idx}
                      style={{
                        width: activeImageIndex === idx ? 18 : 6,
                        backgroundColor:
                          activeImageIndex === idx
                            ? theme.primary
                            : "rgba(255,255,255,0.6)",
                      }}
                      className="h-1.5 rounded-full mx-1"
                    />
                  ))}
                </View>
              </View>
              <View className="p-5">
                <Text
                  style={{ color: theme.text }}
                  className="text-2xl font-black mb-2"
                >
                  {item.name}
                </Text>
                <View className="mb-4">{renderPrice("text-xl font-black")}</View>
                <Text
                  style={{ color: theme.text }}
                  className="text-[15px] font-medium leading-6"
                >
                  {item.description}
                </Text>

                <View className="mt-6">
                  <Text
                    style={{ color: theme.text }}
                    className="text-lg font-black mb-4"
                  >
                    Select Quantity
                  </Text>
                  <View className="flex-row items-center">
                    <View
                      style={{
                        backgroundColor: theme.card,
                        borderColor: theme.border,
                      }}
                      className="flex-row items-center rounded-xl border"
                    >
                      <Pressable
                        onPress={() =>
                          setCustomQty((quantity) => Math.max(1, quantity - 1))
                        }
                        className="p-3"
                      >
                        <Minus
                          size={20}
                          color={customQty > 1 ? theme.primary : theme.muted}
                          strokeWidth={3}
                        />
                      </Pressable>
                      <Text
                        style={{ color: theme.text }}
                        className="text-lg font-black px-4"
                      >
                        {customQty}
                      </Text>
                      <Pressable
                        onPress={increaseCustomQty}
                        className="p-3"
                        disabled={customQty >= maxAddableQuantity}
                      >
                        <Plus
                          size={20}
                          color={
                            customQty < maxAddableQuantity
                              ? theme.primary
                              : theme.muted
                          }
                          strokeWidth={3}
                        />
                      </Pressable>
                    </View>
                    {Number.isFinite(maxAddableQuantity) && (
                      <Text
                        className="ml-4 text-xs font-bold"
                        style={{ color: theme.muted }}
                      >
                        {maxAddableQuantity} available
                      </Text>
                    )}
                  </View>
                </View>

                {customizationOptions.length > 0 && (
                  <View className="mt-6">
                    <Text
                      style={{ color: theme.text }}
                      className="text-lg font-black mb-1"
                    >
                      Add-ons (Optional)
                    </Text>
                    <Text
                      style={{ color: theme.muted }}
                      className="text-[13px] font-semibold mb-4"
                    >
                      Select from the options below
                    </Text>

                    <View
                      style={{
                        backgroundColor: theme.card,
                        borderColor: theme.border,
                      }}
                      className="rounded-[20px] border overflow-hidden"
                    >
                      {customizationGroups.map(
                        (group: any, groupIndex: number) => {
                          const options = customizationOptions.filter(
                            (option: any) => option.group === group,
                          );
                          if (options.length === 0) return null;
                          return (
                            <View
                              key={group._id || `${group.name}-${groupIndex}`}
                            >
                              <Text
                                className="px-4 pt-3 pb-1 text-xs font-black uppercase"
                                style={{ color: theme.muted }}
                              >
                                {group.name}
                              </Text>
                              <Text
                                className="px-4 pb-1 text-xs font-semibold"
                                style={{ color: theme.muted }}
                              >
                                {options.length > 1
                                  ? "Select multiple options"
                                  : "Select an option"}
                              </Text>
                              {options.map((addon: any, index: number) => {
                                const isSelected = selectedAddons.includes(
                                  addon.key,
                                );
                                return (
                                  <Pressable
                                    key={addon.key}
                                    onPress={() => toggleAddon(addon)}
                                    style={{
                                      borderBottomWidth:
                                        index === options.length - 1 ? 0 : 1,
                                      borderBottomColor: theme.border,
                                    }}
                                    className="flex-row items-center p-4"
                                  >
                                    <View
                                      style={{
                                        borderColor: isSelected
                                          ? theme.primary
                                          : theme.muted,
                                        backgroundColor: isSelected
                                          ? theme.primary
                                          : "transparent",
                                      }}
                                      className="w-5 h-5 rounded border-2 items-center justify-center mr-3"
                                    >
                                      {isSelected && (
                                        <CheckCircle2
                                          size={14}
                                          color="#fff"
                                        />
                                      )}
                                    </View>
                                    <Text
                                      style={{ color: theme.text }}
                                      className="flex-1 text-[15px] font-bold"
                                    >
                                      {addon.name}
                                    </Text>
                                    <Text
                                      style={{ color: theme.muted }}
                                      className="text-sm font-semibold"
                                    >
                                      + ₹{addon.price}
                                    </Text>
                                  </Pressable>
                                );
                              })}
                            </View>
                          );
                        },
                      )}
                    </View>
                  </View>
                )}
              </View>
              </ScrollView>
              <View
                style={{
                  backgroundColor: theme.card,
                  borderTopColor: theme.border,
                  paddingBottom: Math.max(insets.bottom, 16),
                }}
                className="absolute bottom-0 inset-x-0 px-5 pt-4 border-t"
              >
                <Pressable
                  onPress={handleAddCustomizedItem}
                  disabled={maxAddableQuantity <= 0 || isSavingCustomization}
                  style={{
                    backgroundColor: theme.primary,
                    opacity:
                      maxAddableQuantity > 0 && !isSavingCustomization
                        ? 1
                        : 0.6,
                  }}
                  className="py-3.5 rounded-xl items-center flex-row justify-center"
                >
                  <Text className="text-white text-[15px] font-black tracking-wide">
                    {isSavingCustomization
                      ? "Saving..."
                      : maxAddableQuantity > 0
                        ? editingCartItem
                          ? "Update Item"
                          : "Add Item"
                        : "No stock left"}
                  </Text>
                  {maxAddableQuantity > 0 && (
                    <>
                      <View className="w-[1px] h-3.5 bg-white/40 mx-3" />
                      <Text className="text-white text-[15px] font-black">
                        ₹{calculateTotal()}
                      </Text>
                    </>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showCartVariants && variantCartItems.length > 0}
        transparent
        animationType="slide"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setShowCartVariants(false)}
      >
        <View className="flex-1 justify-end">
          <Pressable
            onPress={() => setShowCartVariants(false)}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: "rgba(0, 0, 0, 0.4)",
            }}
          />
          <View className="relative w-full">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close customizations"
              onPress={() => setShowCartVariants(false)}
              className="absolute z-10 h-11 w-11 items-center justify-center rounded-full"
              style={{
                top: -52,
                left: "50%",
                marginLeft: -22,
                backgroundColor: "rgba(25, 25, 25, 0.95)",
                elevation: 8,
              }}
            >
              <X size={24} color="#fff" strokeWidth={2.5} />
            </Pressable>
            <View
              style={{
                backgroundColor: theme.card,
                paddingBottom: Math.max(insets.bottom, 16),
                maxHeight: screenHeight * 0.82,
              }}
              className="rounded-t-[28px] overflow-hidden"
            >
              <View
                style={{ borderBottomColor: theme.border }}
                className="px-5 pt-5 pb-4 border-b"
              >
                <View className="flex-row items-start">
                  {hasImageUri(item.image) && (
                    <Image
                      source={{ uri: item.image }}
                      accessibilityLabel={item.name}
                      className="mr-3 h-14 w-14 rounded-xl"
                      resizeMode="cover"
                    />
                  )}
                  <View className="flex-1">
                    <Text
                      className="text-lg font-black"
                      style={{ color: theme.text }}
                    >
                      Customizations for {item.name}
                    </Text>
                    <Text
                      className="mt-1 text-xs font-semibold"
                      style={{ color: theme.muted }}
                    >
                      {variantSheetMode === "add"
                        ? "Add this item again or customize a new one."
                        : "Choose the customization you want to remove."}
                    </Text>
                  </View>
                </View>
              </View>

              <ScrollView
                style={{ flexShrink: 1 }}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8 }}
              >
                {variantCartItems.map((cartItem, index) => {
                  const total = Number(cartItem.total);
                  const unitTotal =
                    Number.isFinite(total) && cartItem.quantity > 0
                      ? total / cartItem.quantity
                      : getBasePrice();
                  const cartItemId = String(cartItem.id || item.id);
                  const isCurrentItem = cartItemId === String(item.id);
                  const addableQuantity = getCartItemAddableQuantity(cartItem);
                  return (
                    <View
                      key={
                        cartItem.cartItemId ||
                        `${cartItemId}-variant-${index}`
                      }
                      style={{ borderBottomColor: theme.border }}
                      className="flex-row items-center py-4 border-b"
                    >
                      <View className="flex-1 pr-2">
                        <Text
                          className="text-sm font-bold"
                          style={{ color: theme.text }}
                          numberOfLines={2}
                        >
                          {cartItem.name || item.name}
                        </Text>
                        <Text
                          className="mt-1 text-xs font-semibold"
                          style={{ color: theme.muted }}
                          numberOfLines={1}
                        >
                          {getCartItemLabel(cartItem)} · ₹{unitTotal} each
                        </Text>
                      </View>
                      <View
                        className="h-9 flex-row items-center rounded-lg border"
                        style={{
                          backgroundColor: theme.bg,
                          borderColor: theme.border,
                        }}
                      >
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove one ${cartItem.name || item.name}`}
                          onPress={() => {
                            const result = isCurrentItem
                              ? onDecrement?.(cartItem.cartItemId)
                              : onDecrementCartItem?.(
                                  cartItemId,
                                  cartItem.cartItemId,
                                );
                            if (cartItem.quantity === 1) {
                              const remainingVariants =
                                variantCartItems.filter(
                                  (candidate, candidateIndex) => {
                                    if (
                                      cartItem.cartItemId &&
                                      candidate.cartItemId
                                    ) {
                                      return (
                                        candidate.cartItemId !==
                                        cartItem.cartItemId
                                      );
                                    }
                                    return candidateIndex !== index;
                                  },
                                );
                              void Promise.resolve(result).then((removed) => {
                                if (
                                  removed !== false &&
                                  remainingVariants.length === 0
                                ) {
                                  setShowCartVariants(false);
                                }
                              });
                            }
                          }}
                          disabled={cartItem.pendingSync}
                          className="h-full justify-center px-2"
                        >
                          <Minus
                            size={15}
                            color={
                              cartItem.pendingSync ? theme.muted : theme.primary
                            }
                            strokeWidth={3}
                          />
                        </Pressable>
                        <Text
                          className="min-w-5 text-center text-xs font-black"
                          style={{ color: theme.text }}
                        >
                          {cartItem.quantity}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Add one ${cartItem.name || item.name}`}
                          onPress={() => addCartVariant(cartItem)}
                          disabled={
                            cartItem.pendingSync || addableQuantity <= 0
                          }
                          className="h-full justify-center px-2"
                        >
                          <Plus
                            size={15}
                            color={
                              !cartItem.pendingSync && addableQuantity > 0
                                ? theme.primary
                                : theme.muted
                            }
                            strokeWidth={3}
                          />
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </ScrollView>

              <Pressable
                onPress={() => openCustomization()}
                disabled={maxAddableQuantity <= 0}
                className="mx-5 mt-3 rounded-xl border py-3.5 items-center"
                style={{
                  borderColor: theme.primary,
                  opacity: maxAddableQuantity > 0 ? 1 : 0.5,
                }}
              >
                <Text
                  className="text-sm font-black"
                  style={{ color: theme.primary }}
                >
                  Add new customization
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

FoodCard.displayName = "FoodCard";

export default memo(FoodCard);
