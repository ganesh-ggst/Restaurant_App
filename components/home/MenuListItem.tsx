import { memo, useCallback } from "react";

import type {
  CustomerCustomizationSelection,
  CustomerMenuItem,
} from "../../services/api/customer";
import FoodCard, { type FoodCardCartLine } from "./FoodCard";

export type MenuCardItem = Omit<CustomerMenuItem, "price"> & {
  id: string;
  price: string;
  time: string;
  rating: string;
  offer: string;
  image: string;
  gallery: string[];
  isVeg: boolean;
  category: string;
};

interface MenuListItemProps {
  item: MenuCardItem;
  cartQuantity: number;
  cartItems: FoodCardCartLine[];
  allCartItems: FoodCardCartLine[];
  onAddToCart: (
    item: MenuCardItem | FoodCardCartLine,
    quantity: number,
    addons: CustomerCustomizationSelection[],
    total: number,
  ) => Promise<boolean> | boolean | void;
  onDecrement: (
    itemId: string,
    cartItemId?: string,
  ) => Promise<boolean> | boolean | void;
  onReplaceCartItem: (
    item: MenuCardItem,
    cartItem: FoodCardCartLine,
    quantity: number,
    addons: CustomerCustomizationSelection[],
    total: number,
  ) => Promise<boolean>;
}

function MenuListItem({
  item,
  cartQuantity,
  cartItems,
  allCartItems,
  onAddToCart,
  onDecrement,
  onReplaceCartItem,
}: MenuListItemProps) {
  const handleAddToCart = useCallback(
    (
      quantity: number,
      addons: CustomerCustomizationSelection[],
      total: number,
    ) => {
      return onAddToCart(item, quantity, addons, total);
    },
    [item, onAddToCart],
  );
  const handleDecrement = useCallback(
    (cartItemId?: string) => onDecrement(item.id, cartItemId),
    [item.id, onDecrement],
  );
  const handleReplaceCartItem = useCallback(
    (
      cartItem: FoodCardCartLine,
      quantity: number,
      addons: CustomerCustomizationSelection[],
      total: number,
    ) => onReplaceCartItem(item, cartItem, quantity, addons, total),
    [item, onReplaceCartItem],
  );

  return (
    <FoodCard
      item={item}
      cartQuantity={cartQuantity}
      cartItems={cartItems}
      allCartItems={allCartItems}
      onAddToCart={handleAddToCart}
      onAddCartItem={onAddToCart}
      onDecrement={handleDecrement}
      onDecrementCartItem={onDecrement}
      onReplaceCartItem={handleReplaceCartItem}
    />
  );
}

export default memo(MenuListItem);
