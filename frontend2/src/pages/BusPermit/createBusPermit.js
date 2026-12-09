import axios from 'axios'
import { toast } from 'react-toastify'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8080'

// Saves a new bus permit from IssueBusPermitModal's form data.
// Shows the success / error toasts and returns true when the permit was created.
// Used by the Bus Permit page and the vehicle view's Quick Add.
export const createBusPermit = async (formData) => {
  try {
    // Prepare data to match backend model
    const permitData = {
      permitNumber: formData.permitNumber,
      permitHolder: formData.permitHolderName,
      vehicleNumber: formData.vehicleNumber,
      routeFrom: formData.routeFrom,
      routeTo: formData.routeTo,
      category: formData.category,
      validFrom: formData.validFrom,
      validTo: formData.validTo,
      issueDate: formData.validFrom,
      permitType: 'Type A',
      validityPeriod: 5,
      fatherName: formData.fatherName || '',
      address: formData.address || '',
      mobileNumber: formData.mobileNumber || '',
      email: formData.email || '',
      vehicleModel: formData.vehicleModel || '',
      vehicleType: formData.vehicleType || '',
      chassisNumber: formData.chassisNumber || '',
      engineNumber: formData.engineNumber || '',
      unladenWeight: formData.unladenWeight ? Number(formData.unladenWeight) : 0,
      grossWeight: formData.grossWeight ? Number(formData.grossWeight) : 0,
      yearOfManufacture: new Date().getFullYear().toString(),
      seatingCapacity: '2',
      goodsType: formData.goodsType || 'General Goods',
      route: 'Chhattisgarh State',
      maxLoadCapacity: formData.grossWeight ? `${formData.grossWeight} kg` : '',
      totalFee: Number(formData.totalFee) || 0,
      paid: Number(formData.paid) || 0,
      balance: Number(formData.balance) || 0,
      status: 'Active',
      permitDocument: formData.permitDocument || undefined
    }

    const response = await axios.post(`${API_URL}/api/bus-permits`, permitData, { withCredentials: true })

    if (!response.data.success) {
      throw new Error(response.data.message || 'Failed to create bus permit')
    }

    toast.success('Bus Permit added successfully!', { position: 'top-right', autoClose: 3000 })
    return true
  } catch (error) {
    console.error('Error creating bus permit:', error)

    // Handle detailed error response from backend
    if (error.response?.data) {
      const errorData = error.response.data

      const mainMessage = errorData.errorCount > 1
        ? `${errorData.message} (${errorData.errorCount} errors)`
        : (errorData.message || 'Failed to create bus permit')

      toast.error(mainMessage, { position: 'top-right', autoClose: 5000 })

      // Show each detailed error if available
      if (errorData.errors && Array.isArray(errorData.errors)) {
        errorData.errors.forEach((err, index) => {
          setTimeout(() => {
            toast.error(`• ${err}`, { position: 'top-right', autoClose: 4000 })
          }, (index + 1) * 150)
        })
      }
    } else {
      toast.error(`Failed to create bus permit: ${error.message}`, { position: 'top-right', autoClose: 5000 })
    }
    return false
  }
}
