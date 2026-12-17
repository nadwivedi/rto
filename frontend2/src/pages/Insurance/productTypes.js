// Insurance product types: the short names used in the Add New Insurance dropdown (GCV, PCV-3W, Mis-D, WC, ...).

export const PRODUCT_TYPES = [
  'GCV', 'GCV-3W', 'Pvt. Car', 'Taxi', 'Two Wheeler', 'Mis-D', 'PCV', 'PCV-3W', 'Health', 'Hyva',
  'Life', 'Fire', 'Burglary', 'WC', 'CPM', 'Travel', 'Marine', 'GPA', 'GMC',
]

// Maps free text (a scanned policy, or an older record saved with a full name such as
// "Goods Carrying Vehicle Package") to one of the short names above; '' if nothing matches.
export const matchProductType = (extractedText) => {
  if (!extractedText) return ''
  // Normalize: uppercase and replace hyphens with spaces so TWO-WHEELER and TWO WHEELER both match
  const t = extractedText.toUpperCase().replace(/-/g, ' ')

  if (/PRIVATE\s*CAR|PRIVATE\s*VEHICLE|PRIVATE\s*MOTORCAR|PKG\s*OD/.test(t)) return 'Pvt. Car'
  if (/TWO\s*WHEEL|2\s*WHEEL|MOTOR\s*CYCLE|BIKE|SCOOTER|MOTORCYCLE/.test(t)) return 'Two Wheeler'
  if (/GCV\s*3W|GOODS.*THREE\s*WHEEL|THREE\s*WHEEL.*GOODS|3\s*WHEEL.*GOODS|GOODS.*3\s*WHEEL/.test(t)) return 'GCV-3W'
  if (/GCV|GOODS\s*CARR|GOODS\s*VEHICLE|LIGHT\s*GOODS|HEAVY\s*GOODS|COMMERCIAL\s*GOODS|HGV|LGV/.test(t)) return 'GCV'
  if (/PCV\s*3W|PASS.*THREE\s*WHEEL|THREE\s*WHEEL.*PASS|AUTO\s*RICKSHAW|E\s*RICKSHAW/.test(t)) return 'PCV-3W'
  if (/TAXI|CAB|HACKNEY/.test(t)) return 'Taxi'
  if (/PCV|PASS.*CAR|PASSENGER\s*CAR|PASSENGER\s*VEHICLE|BUS|PASSENGER\s*CARR/.test(t)) return 'PCV'
  if (/MIS\s*D|MISC.*DOMESTIC|MISCELLANEOUS/.test(t)) return 'Mis-D'
  if (/HEALTH/.test(t)) return 'Health'
  if (/LIFE/.test(t)) return 'Life'
  if (/FIRE/.test(t)) return 'Fire'
  if (/BURGLARY/.test(t)) return 'Burglary'
  if (/MARINE/.test(t)) return 'Marine'
  if (/TRAVEL/.test(t)) return 'Travel'
  if (/GPA|PERSONAL\s*ACCIDENT/.test(t)) return 'GPA'
  if (/GMC|GROUP\s*MED/.test(t)) return 'GMC'
  if (/CPM|CONTRACTOR/.test(t)) return 'CPM'
  if (/WC|WORKER.*COMP|WORKMEN/.test(t)) return 'WC'
  return ''
}

// The label to show for a stored product type: a dropdown name as it is, an older full
// name as its short name, anything else (e.g. a custom "Other" entry) unchanged.
export const productTypeLabel = (type) => {
  if (!type) return ''
  if (PRODUCT_TYPES.includes(type)) return type
  return matchProductType(type) || type
}
