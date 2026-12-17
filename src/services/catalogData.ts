import { DBProduct, DBCategory } from './supabaseBackend'
export { getColorName, COLOR_PALETTE_PRESETS, getProductSelfColor } from './colorService'
export type { ColorVariant } from './colorService'
export * from './colorService'
import { COLOR_PALETTE_PRESETS, getColorName } from './colorService'
import type { ColorVariant } from './colorService'

export function getProductSizes(p?: {
  category?: string
  subCategory?: string
  sub_category?: string
  name?: string
  sizes?: string[]
} | null): string[] {
  if (!p) return ['S', 'M', 'L', 'XL', 'XXL']

  // 1. Explicit admin-configured / product-level sizes ALWAYS take priority
  if (Array.isArray(p.sizes) && p.sizes.length > 0) {
    return p.sizes
  }

  const cat = (p.category || '').toUpperCase()
  const sub = (p.subCategory || p.sub_category || '').toUpperCase()
  const name = (p.name || '').toUpperCase()

  // 2. CROP TOP ZIPPER BRA WITH YOGA PANTS -> S to 4XL
  if (
    cat.includes('ZIPPER') ||
    cat.includes('YOGA PANTS') ||
    sub.includes('YOGA PANTS') ||
    sub.includes('ZIPPER BRA') ||
    name.includes('ZIPPER')
  ) {
    return ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL']
  }

  // 3. NS SHORTS -> XS to XXL
  if (
    sub.includes('NS SHORTS') ||
    name.includes('NS SHORTS') ||
    cat.includes('NS SHORTS')
  ) {
    return ['XS', 'S', 'M', 'L', 'XL', 'XXL']
  }

  // 4. Default for all other items: S to XXL
  return ['S', 'M', 'L', 'XL', 'XXL']
}

export const LIVE_CATEGORIES: DBCategory[] = [
  {
    "name": "GYM TSHIRTS WITH SHORTS",
    "subCategories": [
      "GYM TSHIRTS",
      "NS SHORTS"
    ]
  },
  {
    "name": "JACKETS",
    "subCategories": [
      "ZIPPER JACKET"
    ]
  },
  {
    "name": "AroviaFit Rib Prime Collection",
    "subCategories": [
      "Crop-top with flair pants"
    ]
  },
  {
    "name": "SPORTS BRA WITH GYM SHORTS",
    "subCategories": [
      "Criss cross bra with gym shorts"
    ]
  },
  {
    "name": "CROP TOP ZIPPER BRA WITH YOGA PANTS",
    "subCategories": [
      "CROP TOPS WITH GYM TIGHT/YOGA PANTS"
    ]
  },
  {
    "name": "GREEN FOREST COLLECTION",
    "subCategories": [
      "JUMP SUIT",
      "CROPTOP WITH FLAIR PANTS",
      "GYM SHORTS"
    ]
  },
  {
    "name": "SNOWHITE COLLECTION",
    "subCategories": [
      "JUMP SUIT",
      "CROPTOP WITH FLAIR PANTS",
      "GYM SHORTS"
    ]
  },
  {
    "name": "JUMP SUITS",
    "subCategories": [
      "GREEN FOREST",
      "SNOWHITE"
    ]
  }
]

export const LIVE_PRODUCTS: any[] = []
