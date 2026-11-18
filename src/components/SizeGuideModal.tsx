import React, { useState } from 'react'

export interface SizeGuideModalProps {
  open: boolean
  onClose: () => void
  category?: string
}

export default function SizeGuideModal({ open, onClose, category = 'Bottoms' }: SizeGuideModalProps) {
  const [unit, setUnit] = useState<'inches' | 'cm'>('inches')
  const [activeTab, setActiveTab] = useState<'bottoms' | 'tops' | 'innerwear' | 'swimwear'>(() => {
    const cat = category.toLowerCase()
    if (cat.includes('top')) return 'tops'
    if (cat.includes('bra') || cat.includes('inner')) return 'innerwear'
    if (cat.includes('swim')) return 'swimwear'
    return 'bottoms'
  })

  if (!open) return null

  // Size measurement matrices (Includes "Upto" stretch columns and sizes S through 4XL)
  const bottomsData = [
    { size: 'XS', waistIn: '24 - 26', uptoIn: '28"', hipIn: '34 - 36', lengthIn: '38', waistCm: '61 - 66', uptoCm: '71 cm', hipCm: '86 - 91', lengthCm: '96.5' },
    { size: 'S', waistIn: '27 - 28', uptoIn: '30"', hipIn: '37 - 38', lengthIn: '39', waistCm: '68 - 71', uptoCm: '76 cm', hipCm: '94 - 96', lengthCm: '99' },
    { size: 'M', waistIn: '29 - 31', uptoIn: '33"', hipIn: '39 - 41', lengthIn: '39.5', waistCm: '73 - 78', uptoCm: '84 cm', hipCm: '99 - 104', lengthCm: '100.3' },
    { size: 'L', waistIn: '32 - 34', uptoIn: '36"', hipIn: '42 - 44', lengthIn: '40', waistCm: '81 - 86', uptoCm: '91 cm', hipCm: '106 - 112', lengthCm: '101.6' },
    { size: 'XL', waistIn: '35 - 37', uptoIn: '39"', hipIn: '45 - 47', lengthIn: '40.5', waistCm: '89 - 94', uptoCm: '99 cm', hipCm: '114 - 119', lengthCm: '102.8' },
    { size: 'XXL', waistIn: '38 - 40', uptoIn: '42"', hipIn: '48 - 50', lengthIn: '41', waistCm: '96 - 101', uptoCm: '107 cm', hipCm: '122 - 127', lengthCm: '104' },
    { size: '3XL', waistIn: '41 - 43', uptoIn: '45"', hipIn: '51 - 53', lengthIn: '41.5', waistCm: '104 - 109', uptoCm: '114 cm', hipCm: '129 - 135', lengthCm: '105.4' },
    { size: '4XL', waistIn: '44 - 46', uptoIn: '48"', hipIn: '54 - 56', lengthIn: '42', waistCm: '112 - 117', uptoCm: '122 cm', hipCm: '137 - 142', lengthCm: '106.7' },
  ]

  const topsData = [
    { size: 'XS', bustIn: '30 - 32', uptoIn: '34"', underbustIn: '26 - 27', waistIn: '24 - 26', bustCm: '76 - 81', uptoCm: '86 cm', underbustCm: '66 - 68', waistCm: '61 - 66' },
    { size: 'S', bustIn: '33 - 34', uptoIn: '36"', underbustIn: '28 - 29', waistIn: '27 - 28', bustCm: '83 - 86', uptoCm: '91 cm', underbustCm: '71 - 73', waistCm: '68 - 71' },
    { size: 'M', bustIn: '35 - 37', uptoIn: '39"', underbustIn: '30 - 32', waistIn: '29 - 31', bustCm: '89 - 94', uptoCm: '99 cm', underbustCm: '76 - 81', waistCm: '73 - 78' },
    { size: 'L', bustIn: '38 - 40', uptoIn: '42"', underbustIn: '33 - 35', waistIn: '32 - 34', bustCm: '96 - 101', uptoCm: '107 cm', underbustCm: '84 - 89', waistCm: '81 - 86' },
    { size: 'XL', bustIn: '41 - 43', uptoIn: '45"', underbustIn: '36 - 38', waistIn: '35 - 37', bustCm: '104 - 109', uptoCm: '114 cm', underbustCm: '91 - 96', waistCm: '89 - 94' },
    { size: 'XXL', bustIn: '44 - 46', uptoIn: '48"', underbustIn: '39 - 41', waistIn: '38 - 40', bustCm: '112 - 117', uptoCm: '122 cm', underbustCm: '99 - 104', waistCm: '96 - 101' },
    { size: '3XL', bustIn: '47 - 49', uptoIn: '51"', underbustIn: '42 - 44', waistIn: '41 - 43', bustCm: '119 - 124', uptoCm: '130 cm', underbustCm: '107 - 112', waistCm: '104 - 109' },
    { size: '4XL', bustIn: '50 - 52', uptoIn: '54"', underbustIn: '45 - 47', waistIn: '44 - 46', bustCm: '127 - 132', uptoCm: '137 cm', underbustCm: '114 - 119', waistCm: '112 - 117' },
  ]

  const innerwearData = [
    { size: 'XS', cup: '30A, 30B, 32A', uptoIn: '32"', underbustIn: '26 - 27', underbustCm: '66 - 69', uptoCm: '81 cm' },
    { size: 'S', cup: '32B, 32C, 34A', uptoIn: '34"', underbustIn: '28 - 29', underbustCm: '71 - 74', uptoCm: '86 cm' },
    { size: 'M', cup: '34B, 34C, 36A', uptoIn: '36"', underbustIn: '30 - 32', underbustCm: '76 - 81', uptoCm: '91 cm' },
    { size: 'L', cup: '36B, 36C, 38A', uptoIn: '38"', underbustIn: '33 - 35', underbustCm: '84 - 89', uptoCm: '96 cm' },
    { size: 'XL', cup: '38B, 38C, 40B', uptoIn: '40"', underbustIn: '36 - 38', underbustCm: '91 - 96', uptoCm: '102 cm' },
    { size: 'XXL', cup: '40C, 40D, 42C', uptoIn: '42"', underbustIn: '39 - 41', underbustCm: '99 - 104', uptoCm: '107 cm' },
    { size: '3XL', cup: '42D, 44C, 44D', uptoIn: '44"', underbustIn: '42 - 44', underbustCm: '107 - 112', uptoCm: '112 cm' },
    { size: '4XL', cup: '46C, 46D, 48C', uptoIn: '46"', underbustIn: '45 - 47', underbustCm: '114 - 119', uptoCm: '117 cm' },
  ]

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full p-6 sm:p-8 my-8 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex justify-between items-start border-b border-gray-100 pb-4 mb-5">
          <div>
            <span className="bg-black text-white text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-sm">
              AROVIA FIT ACCURACY
            </span>
            <h3 className="text-xl font-black text-gray-900 mt-1">Size & Measurement Guide</h3>
            <p className="text-xs text-gray-500">Engineered with 4-way Italian stretch compression. Fits true to size.</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-gray-100 hover:bg-black hover:text-white flex items-center justify-center font-bold text-gray-500 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Tab & Unit Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex bg-gray-100 p-1 rounded-lg text-xs font-bold">
            <button
              onClick={() => setActiveTab('bottoms')}
              className={`px-3 py-1.5 rounded-md transition-colors ${activeTab === 'bottoms' ? 'bg-white text-black shadow-xs' : 'text-gray-500 hover:text-black'}`}
            >
              👖 Pants & Leggings
            </button>
            <button
              onClick={() => setActiveTab('tops')}
              className={`px-3 py-1.5 rounded-md transition-colors ${activeTab === 'tops' ? 'bg-white text-black shadow-xs' : 'text-gray-500 hover:text-black'}`}
            >
              👚 Tops & Tees
            </button>
            <button
              onClick={() => setActiveTab('innerwear')}
              className={`px-3 py-1.5 rounded-md transition-colors ${activeTab === 'innerwear' ? 'bg-white text-black shadow-xs' : 'text-gray-500 hover:text-black'}`}
            >
              👙 Sports Bras
            </button>
          </div>

          <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-lg text-xs font-bold">
            <button
              onClick={() => setUnit('inches')}
              className={`px-3 py-1 rounded-md transition-colors ${unit === 'inches' ? 'bg-black text-white' : 'text-gray-500'}`}
            >
              Inches (in)
            </button>
            <button
              onClick={() => setUnit('cm')}
              className={`px-3 py-1 rounded-md transition-colors ${unit === 'cm' ? 'bg-black text-white' : 'text-gray-500'}`}
            >
              Centimeters (cm)
            </button>
          </div>
        </div>

        {/* Measurements Table */}
        <div className="border border-gray-200 rounded-xl overflow-x-auto shadow-xs mb-6">
          {activeTab === 'bottoms' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase font-bold text-[10px]">
                <tr>
                  <th className="p-3">Size</th>
                  <th className="p-3">Waist ({unit === 'inches' ? 'in' : 'cm'})</th>
                  <th className="p-3 text-emerald-800 bg-emerald-50/70">Upto ({unit === 'inches' ? 'in' : 'cm'})</th>
                  <th className="p-3">Hip ({unit === 'inches' ? 'in' : 'cm'})</th>
                  <th className="p-3">Inseam Length</th>
                  <th className="p-3">Standard Fit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 font-medium">
                {bottomsData.map(row => (
                  <tr key={row.size} className="hover:bg-gray-50">
                    <td className="p-3 font-bold text-black">{row.size}</td>
                    <td className="p-3">{unit === 'inches' ? row.waistIn : row.waistCm}</td>
                    <td className="p-3 font-extrabold text-emerald-900 bg-emerald-50/40">{unit === 'inches' ? row.uptoIn : row.uptoCm}</td>
                    <td className="p-3">{unit === 'inches' ? row.hipIn : row.hipCm}</td>
                    <td className="p-3">{unit === 'inches' ? `${row.lengthIn}"` : `${row.lengthCm} cm`}</td>
                    <td className="p-3 text-emerald-700 font-semibold">Comfort 4-Way Stretch</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'tops' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase font-bold text-[10px]">
                <tr>
                  <th className="p-3">Size</th>
                  <th className="p-3">Bust ({unit === 'inches' ? 'in' : 'cm'})</th>
                  <th className="p-3 text-emerald-800 bg-emerald-50/70">Upto ({unit === 'inches' ? 'in' : 'cm'})</th>
                  <th className="p-3">Underbust ({unit === 'inches' ? 'in' : 'cm'})</th>
                  <th className="p-3">Waist ({unit === 'inches' ? 'in' : 'cm'})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 font-medium">
                {topsData.map(row => (
                  <tr key={row.size} className="hover:bg-gray-50">
                    <td className="p-3 font-bold text-black">{row.size}</td>
                    <td className="p-3">{unit === 'inches' ? row.bustIn : row.bustCm}</td>
                    <td className="p-3 font-extrabold text-emerald-900 bg-emerald-50/40">{unit === 'inches' ? row.uptoIn : row.uptoCm}</td>
                    <td className="p-3">{unit === 'inches' ? row.underbustIn : row.underbustCm}</td>
                    <td className="p-3">{unit === 'inches' ? row.waistIn : row.waistCm}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {activeTab === 'innerwear' && (
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase font-bold text-[10px]">
                <tr>
                  <th className="p-3">Size</th>
                  <th className="p-3">Typical Bra Cup Sizes</th>
                  <th className="p-3 text-emerald-800 bg-emerald-50/70">Upto Stretch</th>
                  <th className="p-3">Underbust Band ({unit === 'inches' ? 'in' : 'cm'})</th>
                  <th className="p-3">Support Level</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 font-medium">
                {innerwearData.map(row => (
                  <tr key={row.size} className="hover:bg-gray-50">
                    <td className="p-3 font-bold text-black">{row.size}</td>
                    <td className="p-3 font-bold text-indigo-700">{row.cup}</td>
                    <td className="p-3 font-extrabold text-emerald-900 bg-emerald-50/40">{unit === 'inches' ? row.uptoIn : row.uptoCm}</td>
                    <td className="p-3">{unit === 'inches' ? row.underbustIn : row.underbustCm}</td>
                    <td className="p-3 text-emerald-700 font-semibold">High Bounce Control</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* How to Measure Guide */}
        <div className="bg-gray-50 p-4 rounded-xl border border-gray-200 text-xs space-y-2">
          <h4 className="font-bold text-gray-900 flex items-center gap-1.5">
            <span>📏</span>
            <span>How to Measure Accurately</span>
          </h4>
          <ul className="text-gray-600 space-y-1 pl-4 list-disc text-[11px] leading-relaxed">
            <li><strong>Waist:</strong> Measure around the narrowest part of your torso (typically 2 inches above the navel).</li>
            <li><strong>Hips:</strong> Measure around the fullest point of your hips and glutes, keeping the tape parallel to the floor.</li>
            <li><strong>Bust:</strong> Measure comfortably over the fullest part of your bust with unpadded sports bra.</li>
            <li><strong>Between Sizes?</strong> We recommend sizing down for high-compression gym sessions, or sizing up for relaxed lounging.</li>
          </ul>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            onClick={onClose}
            className="bg-black text-white text-xs font-bold px-6 py-3 rounded-lg hover:bg-gray-800 transition-colors"
          >
            Got It, Back to Product
          </button>
        </div>
      </div>
    </div>
  )
}
