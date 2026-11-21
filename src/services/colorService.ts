export interface ColorVariant {
  color: string
  label?: string
  productId?: number
}

export const COLOR_PALETTE_PRESETS = [
  // Monochromes & Greys
  { color: '#000000', label: 'Black' },
  { color: '#1a1a1a', label: 'Charcoal' },
  { color: '#475569', label: 'Slate' },
  { color: '#6b7280', label: 'Grey' },
  { color: '#9ca3af', label: 'Silver' },
  { color: '#d1d5db', label: 'Ash Grey' },
  { color: '#f5f5f0', label: 'Off White' },
  { color: '#ffffff', label: 'Snow White' },
  // Beiges & Tans
  { color: '#d4b895', label: 'Skin Beige' },
  { color: '#e2cfb4', label: 'Nude Sand' },
  { color: '#a89f91', label: 'Taupe' },
  { color: '#5c4033', label: 'Mocha' },
  { color: '#c19a6b', label: 'Camel' },
  // Greens & Earth
  { color: '#879b87', label: 'Sage Green' },
  { color: '#8a9a86', label: 'Sage Green' },
  { color: '#1e3f20', label: 'Forest Green' },
  { color: '#2d5a27', label: 'Deep Green' },
  { color: '#556b2f', label: 'Olive' },
  { color: '#a8e6cf', label: 'Mint' },
  { color: '#046307', label: 'Emerald' },
  { color: '#b4aa82', label: 'Khaki' },
  // Blues
  { color: '#0f172a', label: 'Navy' },
  { color: '#1d4ed8', label: 'Royal Blue' },
  { color: '#3b82f6', label: 'Twilight Blue' },
  { color: '#0284c7', label: 'Ocean Blue' },
  { color: '#7dd3fc', label: 'Sky Blue' },
  { color: '#0d9488', label: 'Teal' },
  // Reds & Wines
  { color: '#4a0e17', label: 'Wine' },
  { color: '#800000', label: 'Maroon' },
  { color: '#8b3a2b', label: 'Brick' },
  { color: '#b35434', label: 'Brick' },
  { color: '#cc4e3b', label: 'Terracotta' },
  { color: '#dc2626', label: 'Crimson' },
  // Pinks & Purples
  { color: '#fbcfe8', label: 'Baby Pink' },
  { color: '#f472b6', label: 'Little Rose' },
  { color: '#d88a9a', label: 'Dusty Rose' },
  { color: '#c084fc', label: 'Lavender' },
  { color: '#e9d5ff', label: 'Lilac' },
  { color: '#581c87', label: 'Plum' },
  // Yellows & Oranges
  { color: '#fde047', label: 'Butter Yellow' },
  { color: '#f5d77f', label: 'Butter Yellow' },
  { color: '#fef08a', label: 'Lemon' },
  { color: '#d97706', label: 'Mustard' },
  { color: '#fb923c', label: 'Peach' },
  { color: '#f87171', label: 'Coral' },
]

export function getColorName(hex?: string): string {
  if (!hex) return ''
  const clean = hex.toLowerCase().trim()
  const found = COLOR_PALETTE_PRESETS.find(p => p.color.toLowerCase() === clean)
  if (found) return found.label

  // Fallback heuristics for common hexes
  if (clean.includes('879b87') || clean.includes('8a9a86')) return 'Sage Green'
  if (clean.includes('f5d77f') || clean.includes('fde047')) return 'Butter Yellow'
  if (clean.includes('8b3a2b') || clean.includes('b35434')) return 'Brick'

  return hex
}

export function getProductSelfColor(p: {
  id: number | string
  name?: string
  colors?: string[]
  colorVariants?: ColorVariant[]
}): string {
  if (!p) return '#111111'

  // 1. Direct match: variant with productId matching p.id
  if (Array.isArray(p.colorVariants) && p.colorVariants.length > 0) {
    const selfVariant = p.colorVariants.find(v => v.productId && Number(v.productId) === Number(p.id))
    if (selfVariant && selfVariant.color) return selfVariant.color
  }

  // 2. Name-based match: check if product name contains any variant's label or color name
  const nameLower = (p.name || '').toLowerCase()
  if (Array.isArray(p.colorVariants) && p.colorVariants.length > 0) {
    const matched = p.colorVariants.find(v => {
      const label = (v.label || getColorName(v.color) || '').toLowerCase().trim()
      return label && nameLower.includes(label)
    })
    if (matched && matched.color) return matched.color
  }

  // 3. Match from colors array against product name
  if (Array.isArray(p.colors) && p.colors.length > 0) {
    const matched = p.colors.find(c => {
      const label = (getColorName(c) || '').toLowerCase().trim()
      return label && nameLower.includes(label)
    })
    if (matched) return matched
  }

  // 4. Fallback to first colorVariant or first color
  return p.colorVariants?.[0]?.color || p.colors?.[0] || '#111111'
}

export default {
  COLOR_PALETTE_PRESETS,
  getColorName,
  getProductSelfColor
}
