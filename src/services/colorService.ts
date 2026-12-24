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
  if (clean.includes('180c0c')) return 'Dawn Black'
  if (clean.includes('e91c1c') || clean.includes('f472b6')) return 'Little Rose'
  if (clean.includes('3b82f6')) return 'Twilight Blue'
  if (clean.includes('c8b141') || clean.includes('d4b895')) return 'Skin Beige'
  if (clean.includes('c084fc') || clean.includes('e9d5ff')) return 'Lavender'
  if (clean.includes('6b7280')) return 'Grey'
  if (clean.includes('111111') || clean.includes('000000') || clean.includes('1a1a1a')) return 'Black'

  return hex
}

export function getProductSelfColor(p: {
  id: number | string
  name?: string
  colors?: string[]
  colorVariants?: ColorVariant[]
}): string {
  if (!p) return '#111111'

  // 1. Direct match: variant with productId matching p.id is authoritative
  if (Array.isArray(p.colorVariants) && p.colorVariants.length > 0) {
    const selfVariant = p.colorVariants.find(v => v.productId && Number(v.productId) === Number(p.id))
    if (selfVariant && selfVariant.color) return selfVariant.color
  }

  const nameLower = (p.name || '').toLowerCase()

  // 2. Name-based match in colorVariants
  if (Array.isArray(p.colorVariants) && p.colorVariants.length > 0) {
    const matched = p.colorVariants.find(v => {
      const label = (v.label || getColorName(v.color) || '').toLowerCase().trim()
      return label && label.length > 2 && nameLower.includes(label)
    })
    if (matched && matched.color) return matched.color
  }

  // 3. Match from colors array against product name
  if (Array.isArray(p.colors) && p.colors.length > 0) {
    const matched = p.colors.find(c => {
      const label = (getColorName(c) || '').toLowerCase().trim()
      return label && label.length > 2 && nameLower.includes(label)
    })
    if (matched) return matched
  }

  // 4. Fallback to first colorVariant or first color
  return p.colorVariants?.[0]?.color || p.colors?.[0] || '#111111'
}

export function syncProductColorClusters<T extends {
  id: number | string
  name?: string
  colors?: string[]
  colorVariants?: ColorVariant[]
}>(products: T[]): T[] {
  const clusterMap = new Map<number, Set<number>>()

  products.forEach(p => {
    const pId = Number(p.id)
    if (!clusterMap.has(pId)) clusterMap.set(pId, new Set([pId]))
    const pSet = clusterMap.get(pId)!

    if (Array.isArray(p.colorVariants) && p.colorVariants.length > 0) {
      p.colorVariants.forEach(v => {
        if (v.productId) {
          const targetId = Number(v.productId)
          pSet.add(targetId)
          if (!clusterMap.has(targetId)) clusterMap.set(targetId, new Set([targetId]))
          clusterMap.get(targetId)!.add(pId)
        }
      })
    }
  })

  const visited = new Set<number>()
  const finalClusters: (Set<number>)[] = []

  clusterMap.forEach((_, startId) => {
    if (visited.has(startId)) return
    const component = new Set<number>()
    const queue = [startId]
    visited.add(startId)

    while (queue.length > 0) {
      const curr = queue.shift()!
      component.add(curr)
      const neighbors = clusterMap.get(curr) || new Set<number>()
      neighbors.forEach(nbr => {
        if (!visited.has(nbr)) {
          visited.add(nbr)
          queue.push(nbr)
        }
      })
    }
    if (component.size > 1) {
      finalClusters.push(component)
    }
  })

  if (finalClusters.length === 0) return products

  const prodById = new Map<number, T>()
  products.forEach(p => prodById.set(Number(p.id), p))
  const updatedMap = new Map<number, T>()

  finalClusters.forEach(cluster => {
    const variantMap = new Map<string, ColorVariant>()

    cluster.forEach(prodId => {
      const p = prodById.get(prodId)
      if (!p) return
      const selfColor = getProductSelfColor(p)
      const existingSelfVar = p.colorVariants?.find(v => v.productId && Number(v.productId) === Number(prodId))
      const resolvedName = getColorName(selfColor)
      const selfLabel =
        (existingSelfVar?.label && !existingSelfVar.label.startsWith('#') ? existingSelfVar.label : '') ||
        (resolvedName && !resolvedName.startsWith('#') ? resolvedName : '') ||
        p.name ||
        'Color'
      variantMap.set(selfColor.toLowerCase(), {
        color: selfColor,
        label: selfLabel,
        productId: prodId
      })

      if (Array.isArray(p.colorVariants)) {
        p.colorVariants.forEach(v => {
          if (!v.color) return
          const key = v.color.toLowerCase()
          if (!variantMap.has(key)) {
            variantMap.set(key, {
              color: v.color,
              label: v.label || getColorName(v.color) || v.color,
              productId: v.productId || (Number(p.id) === prodId ? prodId : undefined)
            })
          } else {
            const existing = variantMap.get(key)!
            if (!existing.productId && v.productId) {
              existing.productId = v.productId
            }
          }
        })
      }
    })

    const allClusterVariants = Array.from(variantMap.values())

    cluster.forEach(prodId => {
      const p = prodById.get(prodId)
      if (!p) return

      const selfColor = getProductSelfColor(p).toLowerCase()
      const productVariants = [...allClusterVariants].sort((a, b) => {
        if (a.color.toLowerCase() === selfColor) return -1
        if (b.color.toLowerCase() === selfColor) return 1
        return 0
      })

      updatedMap.set(prodId, {
        ...p,
        colorVariants: productVariants,
        colors: productVariants.map(v => v.color)
      })
    })
  })

  return products.map(p => updatedMap.get(Number(p.id)) || p)
}

export default {
  COLOR_PALETTE_PRESETS,
  getColorName,
  getProductSelfColor,
  syncProductColorClusters
}
