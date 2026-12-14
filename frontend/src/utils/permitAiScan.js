// AI scan of a permit document (Part A or Part B): reads the permit number, authorisation number,
// vehicle number, permit holder and validity dates. A PDF (scanned or digital) is rendered to an image
// first, and a large photo is shrunk, so the vision model always gets one clear JPEG.
import axios from 'axios'
import { pdfToImages } from './pdfToImages'
import { normalizeAIExtractedDate } from './dateFormatter'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'
const MAX_SIDE = 2000

const imageToJpeg = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file)
  const img = new Image()
  img.onload = () => {
    const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
    URL.revokeObjectURL(url)
    resolve(canvas.toDataURL('image/jpeg', 0.88))
  }
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not open this image')) }
  img.src = url
})

const toDate = (v) => {
  const d = normalizeAIExtractedDate(v)
  return /^\d{2}-\d{2}-\d{4}$/.test(d) ? d : ''
}

export const isPermitFile = (file) => !!file && (file.type.startsWith('image/') || file.type === 'application/pdf')

/**
 * @param {File} file  image or PDF of the permit
 * @param {'A'|'B'} part  the part the user is uploading
 * @returns {Promise<{documentPart, permitNumber, authorizationNumber, vehicleNumber, permitHolderName, validFrom, validTo}>}
 *   dates as DD-MM-YYYY, '' when not found
 */
export async function scanPermitDocument(file, part) {
  const imageBase64 = file.type === 'application/pdf' ? (await pdfToImages(file, 1))[0] : await imageToJpeg(file)
  if (!imageBase64) throw new Error('Could not read this file')

  const res = await axios.post(`${API_URL}/api/ocr/permit`, { imageBase64, part }, { withCredentials: true })
  if (!res.data?.success) throw new Error(res.data?.message || 'Could not read the permit')
  const d = res.data.data || {}
  const text = (v) => (typeof v === 'string' ? v.trim() : '')
  return {
    documentPart: text(d.documentPart).toUpperCase(),
    permitNumber: text(d.permitNumber).toUpperCase(),
    authorizationNumber: text(d.authorizationNumber).toUpperCase(),
    vehicleNumber: text(d.vehicleNumber).toUpperCase().replace(/[^A-Z0-9]/g, ''),
    permitHolderName: text(d.permitHolderName).toUpperCase(),
    validFrom: toDate(d.validFrom),
    validTo: toDate(d.validTo),
  }
}
