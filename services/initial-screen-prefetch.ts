import AsyncStorage from "@react-native-async-storage/async-storage";

import type { AuthDestination } from "./authRouting";
import { adminDashboardApi, adminNotificationsApi } from "./api/admin-profile";
import { customerApi } from "./api/customer";
import { floorManagerApi } from "./api/floor-manager";
import { managerProfileApi } from "./api/manager-profile";
import { operationsApi } from "./api/operations";
import { profileApi } from "./api/profile";
import { authApi } from "./api/auth";

const ACTIVE_BRANCH_STORAGE_KEY = "@green-spice/active-branch:v1";

type PrefetchRequest = readonly [name: string, request: Promise<unknown>];

async function settlePrefetches(requests: PrefetchRequest[]): Promise<void> {
  const results = await Promise.allSettled(requests.map(([, request]) => request));
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      console.warn(
        `Unable to prefetch first-screen ${requests[index][0]}.`,
        result.reason,
      );
    }
  });
}

async function readSavedBranchId(): Promise<string | undefined> {
  try {
    return (await AsyncStorage.getItem(ACTIVE_BRANCH_STORAGE_KEY)) || undefined;
  } catch (error) {
    console.warn("Unable to read the saved branch for startup prefetch.", error);
    return undefined;
  }
}

async function prefetchCustomerHome(
  branchId?: string,
  isGuest = false,
): Promise<void> {
  const token = isGuest ? null : await authApi.getAccessToken();
  const catalogPromise = settlePrefetches([
    ["branches", customerApi.getBranches()],
    ["categories", customerApi.getCategories()],
    ["offers", customerApi.getOffers()],
  ]);
  const accountPromise = token
    ? settlePrefetches([
        ["profile", profileApi.getMyProfile()],
        ["orders", customerApi.getOrders()],
        ["notifications", profileApi.getNotifications()],
        ["favorites", customerApi.getFavorites()],
      ])
    : Promise.resolve();
  const addressesPromise = token
    ? profileApi.getAddresses().then(
        (addresses) => addresses,
        (error: unknown) => {
          console.warn("Unable to prefetch first-screen addresses.", error);
          return [];
        },
      )
    : Promise.resolve([]);
  const savedBranchPromise = branchId
    ? Promise.resolve(branchId)
    : readSavedBranchId();
  const [addresses, savedBranchId] = await Promise.all([
    addressesPromise,
    savedBranchPromise,
  ]);

  const defaultAddress =
    addresses.find((address) => address.isDefault) || addresses[0];
  const menuPromise = savedBranchId
    ? settlePrefetches([
        [
          "branch menu",
          customerApi.getMenuItems({
            branchId: savedBranchId,
            ...(defaultAddress?._id ? { address: defaultAddress._id } : {}),
            fulfillmentType: "delivery",
            stock: "all",
          }),
        ],
        ["featured reels", customerApi.getFeaturedReels(savedBranchId)],
        ...(token && defaultAddress?._id
          ? [
              [
                "cart",
                customerApi.getCachedCart({
                  branchId: savedBranchId,
                  fulfillmentType: "delivery",
                  addressId: defaultAddress._id,
                }),
              ] as const,
            ]
          : []),
      ])
    : Promise.resolve();

  await Promise.all([catalogPromise, accountPromise, menuPromise]);
}

export async function prefetchInitialScreen(
  destination: AuthDestination,
  branchId?: string,
  isGuest = false,
): Promise<void> {
  switch (destination) {
    case "/(home)/(tabs)":
      await prefetchCustomerHome(branchId, isGuest);
      return;
    case "/(admin)":
      await settlePrefetches([
        ["admin dashboard", adminDashboardApi.getDashboard()],
        ["admin notifications", adminNotificationsApi.getAdminNotifications()],
      ]);
      return;
    case "/(manager)/operations": {
      const dashboardPromise = Promise.allSettled([
        operationsApi.getDashboard(branchId),
      ]);
      const supportingPromise = Promise.allSettled([
        operationsApi.getInventory(),
        operationsApi.getInventoryCandidates(),
        operationsApi.getManagerOffers(),
        operationsApi.getAllOrders(),
        managerProfileApi.getNotifications(1, 20, true),
      ]);
      const [dashboardResults, supportingResults] = await Promise.all([
        dashboardPromise,
        supportingPromise,
      ]);
      const supportingNames = [
        "quick inventory",
        "inventory candidates",
        "offers",
        "orders",
        "notifications",
      ];
      supportingResults.forEach((result, index) => {
        if (result.status === "rejected") {
          console.warn(
            `Unable to prefetch first-screen ${supportingNames[index]}.`,
            result.reason,
          );
        }
      });

      const dashboardResult = dashboardResults[0];
      if (dashboardResult.status === "fulfilled") {
        const dashboardBranchId =
          branchId || dashboardResult.value.branch?._id;
        if (dashboardBranchId) {
          await settlePrefetches([
            [
              "branch menu",
              customerApi.getMenuItems({
                branchId: dashboardBranchId,
                stock: "all",
              }),
            ],
          ]);
        }
      }
      return;
    }
    case "/(manager)/floor":
      await settlePrefetches([
        ["floor dashboard", floorManagerApi.getDashboard()],
        ["floor live state", floorManagerApi.getLiveState()],
        ["floor sessions", floorManagerApi.getSessions()],
        ["floor notifications", managerProfileApi.getNotifications(1, 20, true)],
      ]);
      return;
    case "/(auth)/login":
      return;
  }
}
