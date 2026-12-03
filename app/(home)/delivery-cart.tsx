import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DeliveryCartModal } from "../../components/home/DeliveryCartModal";
import { useAutoRefresh } from "../../hooks/useAutoRefresh";
import { useAppTheme } from "../../hooks/useAppTheme";
import { api } from "../../services/api";
import type {
  CustomerCartContext,
  DeliverySpeed,
} from "../../services/api/customer";
import { useOrderMode } from "../../contexts/HomeContext";
import {
  getDeliveryBranchDistanceKm,
  MAX_DELIVERY_DISTANCE_KM,
} from "../../utils/delivery-branch";

function getCartContext(
  mode: string,
  branchId: string,
  addressId?: string,
): CustomerCartContext {
  if (mode === "Delivery") {
    if (!addressId) {
      throw new Error("Choose a delivery address before updating your cart.");
    }
    return { branchId, addressId, fulfillmentType: "delivery" };
  }
  return {
    branchId,
    fulfillmentType: mode === "Dine-in" ? "dine-in" : "takeaway",
  };
}

function getEntityId(value: any): string | null {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return null;
  return value._id || value.id || null;
}

export default function DeliveryCartScreen() {
  const router = useRouter();
  const { chooseAddress } = useLocalSearchParams<{ chooseAddress?: string }>();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const {
    mode,
    isGuest,
    refreshHomeData,
    refreshCatalogData,
    clearLocalGuestCart,
    activeCart,
    reloadCart,
    activeAddress,
    setActiveAddress,
    activeBranch,
    setActiveBranch,
    addresses,
    branches,
    offers,
    menuItems,
    cartLoaded,
    cartPricing,
    deliveryOptionByBranch,
    handleAddToCart,
    handleDecrementCartItem,
    handleRemoveCartItems,
    applyCartCoupon,
    removeCartCoupon,
    previewCheckout,
    createCustomerOrder,
  } = useOrderMode();
  const isOrderPlaced = useRef(false);
  const hasFocusedCart = useRef(false);
  const hasHandledAddressPrompt = useRef(false);
  const [isAddressPickerOpen, setIsAddressPickerOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [crossSellItems, setCrossSellItems] = useState<any[]>([]);
  const [knownCrossSellItems, setKnownCrossSellItems] = useState<any[]>([]);
  const [selectedDeliverySpeedByBranch, setSelectedDeliverySpeedByBranch] =
    useState<Record<string, DeliverySpeed>>({});
  const refreshCurrentCatalogAndCart = useCallback(async () => {
    if (activeCart.some((item: any) => item.localOnly === true)) {
      await refreshHomeData();
      return;
    }
    await refreshCatalogData();
    if (
      isGuest ||
      !activeBranch?.id ||
      (mode === "Delivery" && !activeAddress?.id)
    ) {
      return;
    }
    await reloadCart(activeBranch.id);
  }, [
    activeCart,
    activeAddress?.id,
    activeBranch,
    isGuest,
    mode,
    refreshHomeData,
    refreshCatalogData,
    reloadCart,
  ]);
  useAutoRefresh(
    refreshCurrentCatalogAndCart,
    Boolean(activeBranch?.id),
    30_000,
    true,
  );
  const categoryIds = useMemo<string[]>(() => {
    const crossSellIds = new Set(knownCrossSellItems.map((item) => item.id));
    const ids = activeCart.flatMap((cartItem: any) => {
      if (crossSellIds.has(cartItem.id)) return [];
      const menuItem = menuItems.find((item: any) => item.id === cartItem.id);
      const categoryId = getEntityId(
        menuItem?.categoryId ?? cartItem.categoryId,
      );
      return categoryId ? [categoryId] : [];
    });
    return [...new Set<string>(ids)].sort();
  }, [activeCart, knownCrossSellItems, menuItems]);
  const categoryKey = categoryIds.join("|");

  useEffect(() => {
    if (!isOrderPlaced.current && cartLoaded && activeCart.length === 0) {
      router.back();
    }
  }, [activeCart.length, cartLoaded, router]);

  useEffect(() => {
    if (
      chooseAddress !== "true" ||
      hasHandledAddressPrompt.current ||
      !cartLoaded
    ) {
      return;
    }

    hasHandledAddressPrompt.current = true;
    if (addresses.length > 0) {
      setIsAddressPickerOpen(true);
      return;
    }

    router.replace({
      pathname: "/(home)/(tabs)/profile/address-form",
      params: {
        source: "current",
        continueToCart: "true",
        cartMode: mode,
      },
    });
  }, [addresses.length, cartLoaded, chooseAddress, mode, router]);

  const openAddressSetup = useCallback(() => {
    if (addresses.length > 0) {
      router.push("/(home)/(tabs)/profile/addresses");
      return;
    }
    router.push({
      pathname: "/(home)/(tabs)/profile/address-form",
      params: { source: "current" },
    });
  }, [addresses.length, router]);

  useFocusEffect(
    useCallback(() => {
      if (!hasFocusedCart.current) {
        hasFocusedCart.current = true;
        return;
      }
      if (mode !== "Delivery" || isGuest || activeAddress?.id) return;
      void refreshCurrentCatalogAndCart().catch((error: unknown) => {
        console.warn("Unable to refresh delivery address information.", error);
      });
    }, [activeAddress?.id, isGuest, mode, refreshCurrentCatalogAndCart]),
  );

  const handleCheckout = useCallback(
    async (
      offerCode?: string,
      selectedDeliveryAddress?: typeof activeAddress,
    ) => {
      if (isGuest) {
        return previewCheckout(offerCode);
      }
      let deliveryAddressId: string | undefined;
      if (mode === "Delivery") {
        const deliveryAddress =
          addresses.length === 1
            ? addresses[0]
            : selectedDeliveryAddress || activeAddress;
        deliveryAddressId = deliveryAddress?.id || undefined;
        if (!deliveryAddressId) {
          if (addresses.length > 1) {
            setIsAddressPickerOpen(true);
            return null;
          }
          Alert.alert(
            "Delivery address needed",
            "Please add a delivery address before continuing.",
            [
              {
                text: "Go back",
                style: "cancel",
              },
              { text: "Add address", onPress: openAddressSetup },
            ],
          );
          return null;
        }

        if (deliveryAddress && activeAddress?.id !== deliveryAddressId) {
          setActiveAddress(deliveryAddress);
        }

        if (!activeBranch?.id) {
          throw new Error("Choose a restaurant branch before checkout.");
        }
        const distanceKm = getDeliveryBranchDistanceKm(
          activeBranch,
          deliveryAddress,
        );
        if (distanceKm === null) {
          Alert.alert(
            "We couldn't check this address",
            "Please update its location or choose another address so we can confirm delivery is available.",
            [
              {
                text: "Manage addresses",
                onPress: openAddressSetup,
              },
              { text: "Not now", style: "cancel" },
            ],
          );
          return null;
        }
        if (distanceKm > MAX_DELIVERY_DISTANCE_KM) {
          Alert.alert(
            "Sorry, we can't deliver there yet",
            `We deliver within ${MAX_DELIVERY_DISTANCE_KM} km of this restaurant. Please choose another address or add a closer one.`,
            [
              {
                text: addresses.length > 1 ? "Choose another" : "Manage addresses",
                onPress: () => {
                  if (addresses.length > 1) {
                    setIsAddressPickerOpen(true);
                  } else {
                    openAddressSetup();
                  }
                },
              },
              { text: "Not now", style: "cancel" },
            ],
          );
          return null;
        }
      }
      if (activeCart.some((item: any) => item.localOnly === true)) {
        await refreshHomeData();
      }
      return previewCheckout(offerCode, deliveryAddressId);
    },
    [
      activeAddress,
      activeBranch,
      activeCart,
      addresses,
      isGuest,
      mode,
      openAddressSetup,
      previewCheckout,
      refreshHomeData,
      setActiveAddress,
    ],
  );

  const handleOrderPlaced = async (paymentResult?: "success" | "rejected") => {
    isOrderPlaced.current = true;
    try {
      if (!activeBranch?.id) {
        throw new Error("Choose a restaurant branch before clearing your cart.");
      }
      if (mode === "Delivery" && !activeAddress?.id) {
        throw new Error("Choose a delivery address before clearing your cart.");
      }
      await api.clearCart(
        getCartContext(mode, activeBranch.id, activeAddress?.id),
      );
      await reloadCart(activeBranch?.id);
    } catch (error) {
      console.warn("Order completed, but the cart could not be refreshed.", error);
    } finally {
      router.replace(
        paymentResult === "rejected" ? "/orders?tab=past" : "/orders",
      );
    }
  };

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await refreshHomeData();
    } catch (error) {
      console.warn("Unable to refresh the delivery cart.", error);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleClearCart = async () => {
    if (isGuest || activeCart.every((item: any) => item.localOnly)) {
      clearLocalGuestCart();
      return;
    }
    if (!activeBranch?.id) {
      throw new Error("Choose a restaurant branch before clearing your cart.");
    }
    if (mode === "Delivery" && !activeAddress?.id) {
      throw new Error("Choose a delivery address before clearing your cart.");
    }
    await api.clearCart(
      getCartContext(mode, activeBranch.id, activeAddress?.id),
    );
    await reloadCart(activeBranch.id);
    if (activeCart.some((item: any) => item.localOnly)) {
      clearLocalGuestCart();
    }
  };

  const handleSelectDeliveryOption = async (
    deliverySpeed: DeliverySpeed | null,
  ) => {
    if (!activeBranch?.id) return;
    if (!deliverySpeed) {
      console.warn("The selected delivery option has no supported speed.");
      return;
    }
    try {
      await api.updateCartDeliveryOption({
        branchId: activeBranch.id,
        deliverySpeed,
      });
      setSelectedDeliverySpeedByBranch((previous) => ({
        ...previous,
        [activeBranch.id]: deliverySpeed,
      }));
      await reloadCart(activeBranch.id);
    } catch (error) {
      console.warn("Unable to update the delivery option.", error);
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (categoryIds.length === 0) return;

    void Promise.allSettled(
      categoryIds.map(async (categoryId) => ({
        categoryId,
        items: await api.getCategoryCrossSells(categoryId),
      })),
    ).then((results) => {
      if (cancelled) return;

      const failures = results.flatMap((result, index) =>
        result.status === "rejected"
          ? [
              `${categoryIds[index]}: ${
                result.reason instanceof Error
                  ? result.reason.message
                  : "Unable to load cross-sell items."
              }`,
            ]
          : [],
      );
      const recommendations = new Map<string, any>();
      for (const result of results) {
        if (result.status !== "fulfilled") continue;
        for (const entry of result.value.items) {
          const reference =
            entry.menuItem || entry.item || entry.menuItemId || entry;
          const itemId = getEntityId(reference);
          if (!itemId) continue;
          const referencedItem =
            typeof reference === "object" && "name" in reference
              ? reference
              : null;
          const menuItem =
            referencedItem || menuItems.find((item: any) => item.id === itemId);
          if (!menuItem || menuItem.isAvailable === false) continue;

          const crossSellItem = {
            ...menuItem,
            id: itemId,
            price:
              typeof menuItem.price === "number"
                ? `₹${menuItem.price}`
                : menuItem.price,
            image:
              menuItem.image ||
              menuItem.imageUrl ||
              menuItem.imageUrls?.[0] ||
              "",
            isVeg: menuItem.isVeg ?? menuItem.foodType?.toLowerCase() === "veg",
          };

          const current = recommendations.get(itemId) || {
            ...crossSellItem,
            sourceCategoryIds: [],
          };
          current.sourceCategoryIds = [
            ...new Set([...current.sourceCategoryIds, result.value.categoryId]),
          ];
          recommendations.set(itemId, current);
        }
      }
      const loadedRecommendations = [...recommendations.values()];
      setCrossSellItems(loadedRecommendations);
      setKnownCrossSellItems((previous) => {
        const itemsById = new Map(previous.map((item) => [item.id, item]));
        for (const item of loadedRecommendations) {
          itemsById.set(item.id, item);
        }
        return [...itemsById.values()];
      });
      if (failures.length > 0) {
        if (__DEV__) {
          console.warn("Unable to load some cart recommendations.", failures);
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [categoryKey, categoryIds, menuItems]);

  const relevantCrossSellItems = useMemo(
    () =>
      crossSellItems.filter((item) =>
        item.sourceCategoryIds.some((id: string) => categoryIds.includes(id)),
      ),
    [categoryIds, crossSellItems],
  );
  const restaurantName =
    activeBranch?.restaurantNames?.find(
      (restaurant: { name: string; isActive: boolean }) =>
        restaurant.isActive && restaurant.name.trim().length > 0,
    )?.name ||
    activeBranch?.name ||
    "Restaurant";
  const displayCart = useMemo(
    () =>
      activeCart.map((cartItem: any) => {
        const recommendation = knownCrossSellItems.find(
          (item) => item.id === cartItem.id,
        );
        if (!recommendation || cartItem.name !== "Menu item") return cartItem;

        const recommendationPrice =
          typeof recommendation.price === "number"
            ? recommendation.price
            : Number(String(recommendation.price).replace(/[^\d.]/g, "")) || 0;
        const cartPrice =
          typeof cartItem.price === "number"
            ? cartItem.price
            : Number(String(cartItem.price).replace(/[^\d.]/g, "")) || 0;

        return {
          ...recommendation,
          ...cartItem,
          name: recommendation.name,
          image: cartItem.image || recommendation.image,
          price: cartPrice > 0 ? cartItem.price : recommendation.price,
          total:
            cartItem.total > 0
              ? cartItem.total
              : recommendationPrice * cartItem.quantity,
          isVeg: recommendation.isVeg,
        };
      }),
    [activeCart, knownCrossSellItems],
  );

  return (
    <DeliveryCartModal
      onClose={() => router.back()}
      cart={displayCart}
      restaurantName={restaurantName}
      onIncrement={handleAddToCart}
      onDecrement={handleDecrementCartItem}
      theme={theme}
      insets={insets}
      activeAddress={mode === "Delivery" ? activeAddress : activeBranch}
      setActiveAddress={
        mode === "Delivery" ? setActiveAddress : setActiveBranch
      }
      orderMode={mode}
      activeBranch={activeBranch}
      isGuest={isGuest}
      isAddressPickerOpen={isAddressPickerOpen}
      onAddressPickerClose={() => setIsAddressPickerOpen(false)}
      addresses={addresses}
      branches={branches}
      offers={offers}
      selectedDeliveryOptionId={
        activeBranch?.id
          ? selectedDeliverySpeedByBranch[activeBranch.id] ??
            deliveryOptionByBranch[activeBranch.id]
          : undefined
      }
      onSelectDeliveryOption={handleSelectDeliveryOption}
      crossSellItems={relevantCrossSellItems}
      onRemoveCartItems={handleRemoveCartItems}
      onClearCart={handleClearCart}
      cartPricing={cartPricing}
      onApplyCoupon={applyCartCoupon}
      onRemoveCoupon={removeCartCoupon}
      onCheckout={handleCheckout}
      onAddAddress={() =>
        router.push({
          pathname: "/(home)/(tabs)/profile/address-form",
          params: { source: "current" },
        })
      }
      onCreateOrder={createCustomerOrder}
      onOrderPlaced={handleOrderPlaced}
      isRefreshing={isRefreshing}
      onRefresh={handleRefresh}
    />
  );
}
