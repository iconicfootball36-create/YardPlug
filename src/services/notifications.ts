import {
  NotificationCategory,
  NotificationPreferences,
  UserInterests,
} from '../types/marketplace';

export function createDefaultNotificationPreferences(userId: string): NotificationPreferences {
  return {
    userId,
    channels: {
      inApp: true,
      push: true,
      email: false,
    },
    categories: {
      orders: true,
      bookings: true,
      messages: true,
      updates: true,
      promotions: true,
    },
    quietHours: {
      enabled: false,
      startHour: 22,
      endHour: 7,
    },
    marketingEnabled: true,
    abandonedCartEnabled: true,
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultUserInterests(userId: string): UserInterests {
  return {
    userId,
    favouriteProductCategories: [],
    favouriteServiceCategories: [],
    favouriteStores: [],
    wishlistProductIds: [],
    locationPreferences: ['Oye-Ekiti'],
    updatedAt: new Date().toISOString(),
  };
}

export type NotificationFilterTab = 'all' | 'orders' | 'messages' | 'bookings' | 'updates';

export const NOTIFICATION_FILTERS: Array<{ key: NotificationFilterTab; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'orders', label: 'Orders' },
  { key: 'messages', label: 'Messages' },
  { key: 'bookings', label: 'Bookings' },
  { key: 'updates', label: 'Updates' },
];

export function matchesNotificationFilter(
  category: NotificationCategory | undefined,
  filter: NotificationFilterTab
): boolean {
  if (filter === 'all') return true;
  if (filter === 'updates') {
    return !category || category === 'updates' || category === 'promotions';
  }
  return category === filter;
}

export function categoryBadgeLabel(category: NotificationCategory | undefined): string {
  switch (category) {
    case 'orders':
      return 'Order';
    case 'bookings':
      return 'Booking';
    case 'messages':
      return 'Message';
    case 'promotions':
      return 'Promote';
    default:
      return 'Update';
  }
}
