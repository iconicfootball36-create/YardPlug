import { Category } from '../types/marketplace';

export const HERO_IMAGE = '/src/assets/images/hero_yardplug_market_1798164773103.jpg';

export const INITIAL_CATEGORIES: Category[] = [
  { id: 'cat_fashion', name: 'Fashion', slug: 'fashion', type: 'both', sortOrder: 1 },
  { id: 'cat_food', name: 'Food', slug: 'food', type: 'product', sortOrder: 2 },
  { id: 'cat_electronics', name: 'Electronics', slug: 'electronics', type: 'both', sortOrder: 3 },
  { id: 'cat_beauty', name: 'Beauty', slug: 'beauty', type: 'both', sortOrder: 4 },
  { id: 'cat_accessories', name: 'Accessories', slug: 'accessories', type: 'product', sortOrder: 5 },
  { id: 'cat_groceries', name: 'Groceries', slug: 'groceries', type: 'product', sortOrder: 6 },
  { id: 'cat_education', name: 'Education', slug: 'education', type: 'product', sortOrder: 7 },
  { id: 'cat_home', name: 'Home Essentials', slug: 'home-essentials', type: 'both', sortOrder: 8 },
];
