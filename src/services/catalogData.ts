import { DBCategory } from './supabaseBackend'
export * from './colorService'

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

  // 2. ZIPPER CROP TOP + SIZE (4XL - 6XL)
  if (
    cat.includes('+ SIZE') ||
    sub.includes('+ SIZE') ||
    name.includes('+ SIZE') ||
    cat.includes('4XL - 6XL') ||
    sub.includes('4XL - 6XL')
  ) {
    return ['4XL', '5XL', '6XL']
  }

  // 3. Standalone ZIPPER CROP TOP -> S, M, L, XL
  if (
    (cat.includes('ZIPPER CROP TOP') || sub.includes('ZIPPER CROP TOP') || name.includes('ZIPPER CROP TOP')) &&
    !cat.includes('YOGA PANTS') &&
    !sub.includes('YOGA PANTS') &&
    !cat.includes('BRA')
  ) {
    return ['S', 'M', 'L', 'XL']
  }

  // 4. JUMP SUITS / GREEN FOREST COLLECTION / SNOWHITE COLLECTION -> S to XL
  if (
    cat.includes('JUMP SUIT') ||
    sub.includes('JUMP SUIT') ||
    name.includes('JUMP SUIT') ||
    cat.includes('GREEN FOREST') ||
    cat.includes('SNOWHITE') ||
    sub.includes('GREEN FOREST') ||
    sub.includes('SNOWHITE') ||
    sub.includes('TEAL BLUE') ||
    sub.includes('MINT GREEN')
  ) {
    return ['S', 'M', 'L', 'XL']
  }

  // 5. CROP TOP ZIPPER BRA WITH YOGA PANTS -> S to 4XL
  if (
    cat.includes('YOGA PANTS') ||
    sub.includes('YOGA PANTS') ||
    sub.includes('ZIPPER BRA') ||
    ((cat.includes('ZIPPER') || name.includes('ZIPPER')) && !cat.includes('JACKET') && !sub.includes('JACKET') && !name.includes('JACKET'))
  ) {
    return ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL']
  }

  // 6. NS SHORTS -> XS to XXL
  if (
    sub.includes('NS SHORTS') ||
    name.includes('NS SHORTS') ||
    cat.includes('NS SHORTS') ||
    cat === 'SHORTS'
  ) {
    return ['XS', 'S', 'M', 'L', 'XL', 'XXL']
  }

  // 7. Standalone FLARE PANTS / FLARE PANTRS -> M to XXL
  if (
    (cat.includes('FLARE PANT') || cat.includes('FLAIR PANT') || cat.includes('FLARE PANTR')) &&
    !cat.includes('RIB PRIME') &&
    !cat.includes('CROP') &&
    !sub.includes('CROP')
  ) {
    return ['M', 'L', 'XL', 'XXL']
  }

  // 8. Default (Rib Prime Collection, Sports Bra with Gym Shorts, Tensil Jacket, T-Shirts): S to XXL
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
