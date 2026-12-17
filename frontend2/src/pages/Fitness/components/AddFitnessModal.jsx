import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { toast } from 'react-toastify';
import { validateVehicleNumberRealtime } from '../../../utils/vehicleNoCheck';
import { handlePaymentCalculation } from '../../../utils/paymentValidation';
import { handleSmartDateInput, normalizeAIExtractedDate } from '../../../utils/dateFormatter';
import { pdfToImages } from '../../../utils/pdfToImages';
import DocumentScannerPreview from '../../../components/DocumentScannerPreview';
import ImageViewer from '../../../components/ImageViewer';
import { replacePaymentsForWork } from '../../../utils/paymentReceivedApi';
import { replaceExpensesForWork } from '../../../utils/expenseBreakdownApi';

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

const AddFitnessModal = ({ isOpen, onClose, onSubmit, prefilledVehicleNumber = '', prefilledOwnerName = '', prefilledMobileNumber = '' }) => {
  const [formData, setFormData] = useState({
    vehicleNumber: prefilledVehicleNumber,
    ownerName: prefilledOwnerName,
    mobileNumber: prefilledMobileNumber,
    partyId: '',
    date: '',
    validFrom: '',
    validTo: '',
    totalFee: '0',
    paid: '0',
    balance: '0',
    feeBreakup: [
      { name: 'Fitness', amount: '' },
      { name: 'PUC', amount: '' },
      { name: 'Radium', amount: '' },
      { name: 'GPS', amount: '' },
      { name: 'Speed Governor', amount: '' }
    ]
  });
  const [vehicleValidation, setVehicleValidation] = useState({ isValid: false, message: '' });
  const [paidExceedsTotal, setPaidExceedsTotal] = useState(false);
  const [fetchingVehicle, setFetchingVehicle] = useState(false);
  const [vehicleError, setVehicleError] = useState('');
  const [vehicleMatches, setVehicleMatches] = useState([]);
  const [showVehicleDropdown, setShowVehicleDropdown] = useState(false);
  const [selectedDropdownIndex, setSelectedDropdownIndex] = useState(0);
  const dropdownItemRefs = useRef([]);
  const fitnessManualInputRef = useRef(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [scanningFile, setScanningFile] = useState(null);
  const [isExtractingFitness, setIsExtractingFitness] = useState(false);
  const [fitnessDocumentBase64, setFitnessDocumentBase64] = useState('');
  const [fitnessDocumentName, setFitnessDocumentName] = useState('');
  const [showDocumentPreview, setShowDocumentPreview] = useState(false);
  const [paymentReceived, setPaymentReceived] = useState([{ date: '', amount: '', paymentMode: 'Cash', remark: '', receivedBy: '' }]);
  const [expenseItems, setExpenseItems] = useState([{ date: '', name: '', amount: '', remark: '' }]);
  const [showAdditionalDetails, setShowAdditionalDetails] = useState(false);
  const [employees, setEmployees] = useState([])
  const [activeFitnessCheck, setActiveFitnessCheck] = useState(null); // { loading } | { loading:false, exists:false } | { loading:false, exists:true, validFrom, validTo } | null
  const isOcrUpdate = useRef(false);

  // Reset form when modal closes or when prefilled values change
  useEffect(() => {
    if (!isOpen) {
      setFormData({
        vehicleNumber: prefilledVehicleNumber,
        ownerName: prefilledOwnerName,
        mobileNumber: prefilledMobileNumber,
        partyId: '',
        date: '',
        validFrom: '',
        validTo: '',
        totalFee: '0',
        paid: '0',
        balance: '0',
        feeBreakup: [
          { name: 'Fitness', amount: '' },
          { name: 'PUC', amount: '' },
          { name: 'Radium', amount: '' },
          { name: 'GPS', amount: '' },
          { name: 'Speed Governor', amount: '' }
        ]
      });
      setPaidExceedsTotal(false);
      setVehicleValidation({ isValid: false, message: '' });
      setFetchingVehicle(false);
      setVehicleError('');
      setVehicleMatches([]);
      setShowVehicleDropdown(false);
      setSelectedDropdownIndex(0);
      setScanningFile(null);
      setIsExtractingFitness(false);
      setFitnessDocumentBase64('');
      setFitnessDocumentName('');
      setShowDocumentPreview(false);
      setActiveFitnessCheck(null);
    }
  }, [isOpen, prefilledVehicleNumber, prefilledOwnerName, prefilledMobileNumber]);

  // Set prefilled values when modal opens
  useEffect(() => {
    if (isOpen && (prefilledVehicleNumber || prefilledOwnerName || prefilledMobileNumber)) {
      setFormData(prev => ({
        ...prev,
        vehicleNumber: prefilledVehicleNumber,
        ownerName: prefilledOwnerName,
        mobileNumber: prefilledMobileNumber
      }));
      // Mark vehicle as valid if prefilled
      if (prefilledVehicleNumber) {
        setVehicleValidation({ isValid: true, message: 'Vehicle number prefilled' });
      }
    }
  }, [isOpen, prefilledVehicleNumber, prefilledOwnerName, prefilledMobileNumber]);

  // Calculate valid to date (1 year from valid from)
  useEffect(() => {
    if (isOcrUpdate.current) return; // Prevent overwriting validTo if populated via OCR
    if (formData.validFrom) {
      // Parse DD-MM-YYYY
      const parts = formData.validFrom.split(/[/-]/); // Splits on both "/" and "-"
      if (parts.length === 3) {
        const day = parseInt(parts[0], 10);
        const month = parseInt(parts[1], 10) - 1; // Month is 0-indexed
        const year = parseInt(parts[2], 10);

        // Check if date is valid
        if (!isNaN(day) && !isNaN(month) && !isNaN(year) && year > 1900) {
          const validFromDate = new Date(year, month, day);

          // Check if the date object is valid
          if (!isNaN(validFromDate.getTime())) {
            const validToDate = new Date(validFromDate);
            validToDate.setFullYear(validToDate.getFullYear() + 1);
            // Subtract 1 day
            validToDate.setDate(validToDate.getDate() - 1);

            // Format date to DD-MM-YYYY
            const newDay = String(validToDate.getDate()).padStart(2, '0');
            const newMonth = String(validToDate.getMonth() + 1).padStart(2, '0');
            const newYear = validToDate.getFullYear();

            setFormData(prev => ({
              ...prev,
              validTo: `${newDay}-${newMonth}-${newYear}`
            }));
          }
        }
      }
    }
  }, [formData.validFrom]);

  // Fetch vehicle details when registration number is entered
  useEffect(() => {
    const fetchVehicleDetails = async () => {
      const searchInput = formData.vehicleNumber.trim();

      // Only fetch if search input has at least 4 characters
      if (searchInput.length < 4) {
        setVehicleError('');
        setVehicleMatches([]);
        setShowVehicleDropdown(false);
        setSelectedDropdownIndex(0);
        return;
      }

      setFetchingVehicle(true);
      setVehicleError('');

      try {
        const response = await axios.get(`${API_URL}/api/vehicle-registrations/search/${searchInput}`, { withCredentials: true });

        if (response.data.success) {
          // Check if multiple vehicles found
          if (response.data.multiple) {
            // Show dropdown with multiple matches
            setVehicleMatches(response.data.data);
            setShowVehicleDropdown(true);
            setSelectedDropdownIndex(0); // Reset to first item
            setVehicleError('');
          } else {
            // Single match found - auto-fill including full vehicle number, mobile number, and partyId
            const vehicleData = response.data.data;
            setFormData(prev => ({
              ...prev,
              vehicleNumber: vehicleData.registrationNumber, // Replace partial input with full number
              ownerName: vehicleData.ownerName || '',
              mobileNumber: vehicleData.mobileNumber || prev.mobileNumber,
              partyId: vehicleData.partyId?._id || vehicleData.partyId || ''
            }));
            // Validate the full vehicle number
            const validation = validateVehicleNumberRealtime(vehicleData.registrationNumber);
            setVehicleValidation(validation);
            setVehicleError('');
            setVehicleMatches([]);
            setShowVehicleDropdown(false);
          }
        }
      } catch (error) {
        console.error('Error fetching vehicle details:', error);
        if (error.response && error.response.status === 404) {
          setVehicleError('No vehicles found matching the search');
        } else {
          setVehicleError('Error fetching vehicle details');
        }
        setVehicleMatches([]);
        setShowVehicleDropdown(false);
        setSelectedDropdownIndex(0);
      } finally {
        setFetchingVehicle(false);
      }
    };

    // Debounce the API call - wait 500ms after user stops typing
    const timeoutId = setTimeout(() => {
      if (formData.vehicleNumber) {
        fetchVehicleDetails();
      }
    }, 500); // Wait 500ms after user stops typing

    return () => clearTimeout(timeoutId);
  }, [formData.vehicleNumber]);

  // Check if vehicle already has an active fitness certificate
  useEffect(() => {
    const vehicleNum = formData.vehicleNumber.trim();
    if (vehicleNum.length < 4) {
      setActiveFitnessCheck(null);
      return;
    }

    setActiveFitnessCheck({ loading: true });

    const timeoutId = setTimeout(async () => {
      try {
        const res = await axios.get(`${API_URL}/api/fitness/check-vehicle/${encodeURIComponent(vehicleNum)}`, {
          withCredentials: true
        });
        if (res.data.success) {
          setActiveFitnessCheck(res.data.data.hasActiveFitness
            ? { loading: false, exists: true, validFrom: res.data.data.validFrom, validTo: res.data.data.validTo }
            : { loading: false, exists: false }
          );
        } else {
          setActiveFitnessCheck(null);
        }
      } catch {
        setActiveFitnessCheck(null);
      }
    }, 500);

    return () => clearTimeout(timeoutId);
  }, [formData.vehicleNumber]);

  // Auto-scroll to selected dropdown item
  useEffect(() => {
    if (showVehicleDropdown && dropdownItemRefs.current[selectedDropdownIndex]) {
      dropdownItemRefs.current[selectedDropdownIndex]?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest'
      });
    }
  }, [selectedDropdownIndex, showVehicleDropdown]);

  // Handle vehicle selection from dropdown
  const handleVehicleSelect = (vehicle) => {
    setFormData(prev => ({
      ...prev,
      vehicleNumber: vehicle.registrationNumber,
      ownerName: vehicle.ownerName || '',
      mobileNumber: vehicle.mobileNumber || prev.mobileNumber,
      partyId: vehicle.partyId?._id || vehicle.partyId || ''
    }));
    setShowVehicleDropdown(false);
    setVehicleMatches([]);
    setVehicleError('');
    setSelectedDropdownIndex(0);

    // Validate the selected vehicle number
    const validation = validateVehicleNumberRealtime(vehicle.registrationNumber);
    setVehicleValidation(validation);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Handle dropdown navigation
      if (showVehicleDropdown && vehicleMatches.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedDropdownIndex(prev => (prev + 1) % vehicleMatches.length);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedDropdownIndex(prev => (prev - 1 + vehicleMatches.length) % vehicleMatches.length);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          handleVehicleSelect(vehicleMatches[selectedDropdownIndex]);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setShowVehicleDropdown(false);
          setVehicleMatches([]);
        }
        return;
      }

      // Ctrl+Enter to submit
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        document.querySelector('form')?.requestSubmit();
      }
      // Escape to close
      if (e.key === 'Escape') {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
      return () => document.removeEventListener('keydown', handleKeyDown);
    }
  }, [isOpen, onClose, showVehicleDropdown, vehicleMatches, selectedDropdownIndex]);

  useEffect(() => {
    axios.get(`${API_URL}/api/employees`, { withCredentials: true })
      .then(res => setEmployees(res.data.data || []))
      .catch(() => {})
  }, [])

  const handleChange = (e) => {
    const { name, value } = e.target;

    // Handle vehicle number with validation only (no enforcement)
    if (name === 'vehicleNumber') {
      // Convert to uppercase
      const upperValue = value.toUpperCase();

      const validation = validateVehicleNumberRealtime(upperValue);
      setVehicleValidation(validation);

      setFormData(prev => ({
        ...prev,
        [name]: upperValue
      }));
      return;
    }

    // Auto-calculate balance when totalFee or paid changes
    if (name === 'totalFee' || name === 'paid') {
      // Remove leading zero when user starts typing
      let finalValue = value;
      if (value.length > 0) {
        if (name === 'totalFee' && formData.totalFee === '0') {
          finalValue = value.replace(/^0+/, '') || '0';
        } else if (name === 'paid' && formData.paid === '0') {
          finalValue = value.replace(/^0+/, '') || '0';
        }
      }

      setFormData(prev => {
        const paymentResult = handlePaymentCalculation(name, finalValue, prev);

        // Reset validation flag since paid is now capped
        setPaidExceedsTotal(paymentResult.paidExceedsTotal);

        return {
          ...prev,
          [name]: name === 'paid' ? paymentResult.paid : finalValue,
          totalFee: name === 'totalFee' ? finalValue : prev.totalFee,
          paid: name === 'paid' ? paymentResult.paid : prev.paid,
          balance: paymentResult.balance
        };
      });
      return;
    }

    // Handle date fields with smart validation and formatting
    if (name === 'date' || name === 'validFrom' || name === 'validTo') {
      const formatted = handleSmartDateInput(value, formData[name] || '');
      if (formatted !== null) {
        setFormData(prev => ({
          ...prev,
          [name]: formatted
        }));
      }
      return;
    }

    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleDateBlur = (e) => {
    const { name, value } = e.target;

    if (!value) return; // Skip if empty

    // Remove all non-digit characters
    let digitsOnly = value.replace(/[^\d]/g, '');

    // Limit to 8 digits (DDMMYYYY)
    digitsOnly = digitsOnly.slice(0, 8);

    // Parse parts
    let day = '';
    let month = '';
    let year = '';

    if (digitsOnly.length >= 2) {
      day = digitsOnly.slice(0, 2);
      let dayNum = parseInt(day, 10);

      // Validate day: 01-31
      if (dayNum === 0) dayNum = 1;
      if (dayNum > 31) dayNum = 31;
      day = String(dayNum).padStart(2, '0');
    } else if (digitsOnly.length === 1) {
      day = '0' + digitsOnly[0];
    }

    if (digitsOnly.length >= 4) {
      month = digitsOnly.slice(2, 4);
      let monthNum = parseInt(month, 10);

      // Validate month: 01-12
      if (monthNum === 0) monthNum = 1;
      if (monthNum > 12) monthNum = 12;
      month = String(monthNum).padStart(2, '0');
    } else if (digitsOnly.length === 3) {
      month = '0' + digitsOnly[2];
    }

    if (digitsOnly.length >= 5) {
      year = digitsOnly.slice(4);

      // Auto-expand 2-digit year to 4-digit
      if (year.length === 2) {
        const yearNum = parseInt(year, 10);
        year = String(yearNum <= 50 ? 2000 + yearNum : 1900 + yearNum);
      } else if (year.length === 4) {
        // Keep as is
      } else if (year.length > 4) {
        year = year.slice(0, 4);
      }
    }

    // Format the date only if we have at least day and month
    if (day && month) {
      let formatted = `${day}-${month}`;
      if (year) {
        formatted += `-${year}`;
      }

      setFormData(prev => ({
        ...prev,
        [name]: formatted
      }));
    }
  };

  // Handle Enter key to navigate to next field instead of submitting
  const handleInputKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();

      // Get current tabIndex
      const currentTabIndex = parseInt(e.target.getAttribute('tabIndex'));

      // Calculate the last fee breakup amount tabIndex (7 + number of fee breakup items - 1)
      const lastFeeBreakupTabIndex = 8 + formData.feeBreakup.length - 1;

      // If we're on the last fee breakup amount field, submit the form
      if (currentTabIndex === lastFeeBreakupTabIndex) {
        document.querySelector('form')?.requestSubmit();
        return;
      }

      // Find next input with tabIndex
      const nextTabIndex = currentTabIndex + 1;
      const nextInput = document.querySelector(`input[tabIndex="${nextTabIndex}"]`);

      if (nextInput) {
        nextInput.focus();
      }
    }
  };

  // Fee Breakup Handlers
  const addFeeBreakupItem = () => {
    setFormData(prev => ({
      ...prev,
      feeBreakup: [...prev.feeBreakup, { name: '', amount: '' }]
    }));
  };

  const removeFeeBreakupItem = (index) => {
    setFormData(prev => ({
      ...prev,
      feeBreakup: prev.feeBreakup.filter((_, i) => i !== index)
    }));
  };

  const handleFeeBreakupChange = (index, field, value) => {
    setFormData(prev => ({
      ...prev,
      feeBreakup: prev.feeBreakup.map((item, i) =>
        i === index ? { ...item, [field]: value } : item
      )
    }));
  };

  const handleFitnessExtractionUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type === 'application/pdf') {
       e.target.value = '';
       
       // PDF: render to images for vision OCR, store original PDF as document
       setIsExtractingFitness(true);
       const updateToast = toast.info('Rendering Fitness PDF pages, please wait...', { autoClose: false, isLoading: true });
       try {
         // Step 1: Render PDF → JPEG images (works for scanned & digital PDFs)
         const pageImages = await pdfToImages(file, 1); // page 1 is enough for fitness cert
         if (!pageImages || pageImages.length === 0) {
           toast.dismiss(updateToast);
           toast.error('Could not render PDF pages. Please try a different file.', { position: 'top-right', autoClose: 3000 });
           setIsExtractingFitness(false);
           return;
         }

         const imageBase64ForOcr = pageImages[0]; // JPEG base64
         toast.update(updateToast, { render: 'Analyzing Fitness document, please wait...', isLoading: true });

         // Step 2: Send rendered image to OCR (vision model)
         try {
           const response = await axios.post(
             `${API_URL}/api/ocr/fitness`,
             { imageBase64: imageBase64ForOcr },
             { withCredentials: true }
           );

           if (response.data.success && response.data.data) {
             const resultData = response.data.data;
             isOcrUpdate.current = true;

             setFormData(prev => {
               const updated = { ...prev };
               Object.keys(resultData).forEach(key => {
                 if (resultData[key] && Object.prototype.hasOwnProperty.call(updated, key)) {
                   if (key === 'validFrom' || key === 'validTo') {
                     const normalizedStr = normalizeAIExtractedDate(resultData[key]);
                     const formatted = handleSmartDateInput(normalizedStr, '');
                     if (formatted) updated[key] = formatted;
                   } else {
                     updated[key] = resultData[key].toUpperCase();
                   }
                 }
               });
               if (resultData.vehicleNumber) {
                 const validation = validateVehicleNumberRealtime(resultData.vehicleNumber);
                 setVehicleValidation(validation);
               }
               return updated;
             });
             setTimeout(() => { isOcrUpdate.current = false; }, 200);

             // Step 3: Store original PDF base64 as the document (saved on submit)
             const pdfReader = new FileReader();
             pdfReader.onloadend = () => {
               setFitnessDocumentBase64(pdfReader.result);
               setFitnessDocumentName(file.name || 'fitness.pdf');
             };
             pdfReader.readAsDataURL(file);

             toast.dismiss(updateToast);
             toast.success('Fitness Details Extracted Successfully!', { position: 'top-right', autoClose: 3000 });
           } else {
             toast.dismiss(updateToast);
             toast.error('Failed to extract data from Fitness PDF.', { position: 'top-right', autoClose: 3000 });
           }
         } catch (err) {
           console.error('Fitness OCR error:', err);
           toast.dismiss(updateToast);
           toast.error('Server error during OCR processing.', { position: 'top-right', autoClose: 3000 });
         } finally {
           setIsExtractingFitness(false);
         }
       } catch (err) {
         console.error('PDF render error:', err);
         toast.dismiss(updateToast);
         toast.error('Error rendering PDF. Please try a different file.', { position: 'top-right', autoClose: 3000 });
         setIsExtractingFitness(false);
       }
    } else if (file.type.startsWith('image/')) {
       // Send to scanner preview
       setScanningFile(file);
       e.target.value = '';
    } else {
       toast.error('Please upload an image or PDF file for extraction.', { position: 'top-right', autoClose: 3000 });
       return;
    }
  }

  const handleScannerConfirm = async (processedImageFile) => {
    setScanningFile(null);
    await processExtraction(processedImageFile);
  }

  const processExtraction = async (fileToProcess) => {
    setIsExtractingFitness(true);
    const updateToast = toast.info('Analyzing document, please wait...', { autoClose: false, isLoading: true });

    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        try {
          const base64String = reader.result;
          setFitnessDocumentBase64(base64String);
          setFitnessDocumentName(fileToProcess.name || '');
          const response = await axios.post(
            `${API_URL}/api/ocr/fitness`,
            { imageBase64: base64String },
            { withCredentials: true }
          );

          if (response.data.success && response.data.data) {
            const resultData = response.data.data;
            
            isOcrUpdate.current = true; // Block auto-calculate effect

            // Map the result properties to formData safely
            setFormData(prev => {
              const updated = { ...prev };
              Object.keys(resultData).forEach(key => {
                if (resultData[key] && Object.prototype.hasOwnProperty.call(updated, key)) {
                  if (key === 'validFrom' || key === 'validTo') {
                      const normalizedStr = normalizeAIExtractedDate(resultData[key]);
                      const formatted = handleSmartDateInput(normalizedStr, '');
                      if (formatted) updated[key] = formatted;
                  } else {
                      updated[key] = resultData[key].toUpperCase();
                  }
                }
              });

              // Trigger vehicle validation if registrationNumber changes
              if (resultData.vehicleNumber) {
                 const validation = validateVehicleNumberRealtime(resultData.vehicleNumber);
                 setVehicleValidation(validation);
              }
              
              return updated;
            });
            
            // Release the block after rendering
            setTimeout(() => { isOcrUpdate.current = false; }, 200);

            toast.dismiss(updateToast);
            toast.success('Fitness Details Extracted Successfully!', { position: 'top-right', autoClose: 3000 });

          } else {
            toast.dismiss(updateToast);
            toast.error('Failed to extract data correctly.', { position: 'top-right', autoClose: 3000 });
          }
        } catch (err) {
            console.error(err);
            toast.dismiss(updateToast);
            toast.error('Server error during OCR processing.', { position: 'top-right', autoClose: 3000 });
        } finally {
            setIsExtractingFitness(false);
        }
      };
      
      reader.readAsDataURL(fileToProcess);

    } catch (err) {
      toast.dismiss(updateToast);
      toast.error('Error reading the file.', { position: 'top-right', autoClose: 3000 });
      setIsExtractingFitness(false);
    }
  }

  const handleFitnessManualUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type.startsWith('image/') || file.type === 'application/pdf') {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFitnessDocumentBase64(reader.result);
        setFitnessDocumentName(file.name || '');
      };
      reader.readAsDataURL(file);
      toast.success('Document uploaded successfully.', { position: 'top-right', autoClose: 3000 });
    } else {
      toast.error('Please upload an image or PDF file.', { position: 'top-right', autoClose: 3000 });
    }
    e.target.value = '';
  }

  const handleFitnessRemoveDocument = () => {
    setFitnessDocumentBase64('');
    setFitnessDocumentName('');
    toast.info('Fitness document removed', { position: 'top-right', autoClose: 2000 });
  }

  const addExpenseItem = () => {
    setExpenseItems(prev => [...prev, { date: '', name: '', amount: '', remark: '' }]);
  };

  const removeExpenseItem = (index) => {
    setExpenseItems(prev => prev.filter((_, i) => i !== index));
  };

  const handleExpenseBreakupChange = (index, field, value) => {
    setExpenseItems(prev => prev.map((item, i) =>
      i === index ? { ...item, [field]: value } : item
    ));
  };

  const addPaymentReceivedItem = () => {
    setPaymentReceived(prev => [...prev, { date: '', amount: '', paymentMode: 'Cash', remark: '', receivedBy: '' }]);
  };

  const removePaymentReceivedItem = (index) => {
    setPaymentReceived(prev => prev.filter((_, i) => i !== index));
  };

  const handlePaymentReceivedChange = (index, field, value) => {
    setPaymentReceived(prev => prev.map((item, i) =>
      i === index ? { ...item, [field]: value } : item
    ));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Ensure vehicle number is 7-10 characters for submission
    if (formData.vehicleNumber && formData.vehicleNumber.length > 10) {
      toast.error('Vehicle number must be 10 characters or less');
      return;
    }

    // Block if an active fitness already exists for this vehicle
    if (activeFitnessCheck?.exists) {
      toast.error(
        `Cannot save — vehicle already has an active fitness certificate (valid till ${activeFitnessCheck.validTo || 'N/A'}).`,
        { autoClose: 5000 }
      );
      return;
    }

    // Validate paid amount doesn't exceed total fee
    if (paidExceedsTotal) {
      toast.error('Paid amount cannot be more than the total fee!');
      return;
    }

    // Validate payment breakdown doesn't exceed total fee
    const totalReceived = paymentReceived.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);
    if (totalReceived > parseFloat(formData.totalFee || 0)) {
      toast.error('Total received amount in payment breakdown cannot be greater than the total fee!');
      return;
    }

    // Filter out empty fee breakup items
    const filteredFeeBreakup = formData.feeBreakup.filter(item =>
      item.name && item.amount && parseFloat(item.amount) > 0
    );

    const dataToSubmit = {
      vehicleNumber: formData.vehicleNumber,
      ownerName: formData.ownerName,
      mobileNumber: formData.mobileNumber,
      date: formData.date || undefined,
      partyId: formData.partyId || null,
      validFrom: formData.validFrom,
      validTo: formData.validTo,
      totalFee: parseFloat(formData.totalFee),
      paid: parseFloat(formData.paid),
      balance: parseFloat(formData.balance),
      feeBreakup: filteredFeeBreakup,
      fitnessDocumentBase64: fitnessDocumentBase64 || undefined,
      fitnessDocumentName: fitnessDocumentName || undefined
    };

    // Make API call
    setIsSubmitting(true);
    try {
      const response = await axios.post(`${API_URL}/api/fitness`, dataToSubmit, {
        withCredentials: true
      });

      if (response.data.success) {
        const recordId = response.data.data?._id;

        const validPayments = paymentReceived.filter(p => p.date && p.amount && parseFloat(p.amount) > 0);
        if (validPayments.length > 0 && recordId) {
          try {
            await replacePaymentsForWork('FITNESS', recordId, validPayments);
          } catch (paymentErr) {
            console.error('Failed to save payment received entries:', paymentErr);
            toast.warn('Fitness record saved, but payment breakdown could not be saved.');
          }
        }

        const validExpenses = expenseItems.filter(e => e.date && e.name && e.amount && parseFloat(e.amount) > 0);
        if (recordId) {
          try {
            await replaceExpensesForWork('FITNESS', recordId, validExpenses);
          } catch (expErr) {
            console.error('Failed to save expense entries:', expErr);
            toast.warn('Fitness record saved, but expense breakdown could not be saved.');
          }
        }

        toast.success('Fitness record added successfully!');

        if (onSubmit) {
          onSubmit();
        }

        onClose();
      }
    } catch (error) {
      console.error('Error adding fitness:', error);
      toast.error(error.response?.data?.message || 'Failed to add fitness record');
    } finally {
      setIsSubmitting(false);
    }
    setFormData({
      vehicleNumber: '',
      ownerName: '',
      mobileNumber: '',
      partyId: '',
      date: '',
      validFrom: '',
      validTo: '',
      totalFee: '0',
      paid: '0',
      balance: '0',
      feeBreakup: [
        { name: 'Fitness', amount: '' },
        { name: 'PUC', amount: '' },
        { name: 'Radium', amount: '' },
        { name: 'GPS', amount: '' },
        { name: 'Speed Governor', amount: '' }
      ]
    });
    setPaymentReceived([{ date: '', amount: '', paymentMode: 'Cash', remark: '' }]);
    setExpenseItems([{ date: '', name: '', amount: '', remark: '' }]);
    setShowAdditionalDetails(false);
    setVehicleValidation({ isValid: false, message: '' });
    setPaidExceedsTotal(false);
    setFitnessDocumentBase64('');
    setFitnessDocumentName('');
    onClose();
  };

  if (!isOpen) return null;

  const isPdfDocument = fitnessDocumentBase64.startsWith('data:application/pdf');

  return (
    <div className='fixed inset-0 bg-black/60 z-[70] flex items-center justify-center p-3 md:p-6'>
      <div className='bg-white rounded-2xl shadow-[0_24px_60px_-20px_rgba(15,23,42,0.45)] ring-1 ring-slate-900/5 w-[720px] max-w-[90vw] max-h-[94vh] overflow-hidden flex flex-col'>
        {/* Header */}
        <div className='relative shrink-0 overflow-hidden bg-gradient-to-r from-[#0f5559] via-[#14666b] to-[#1d8a84] px-4 py-3 text-white shadow-[0_8px_20px_-12px_rgba(15,85,89,0.7)] md:px-5 md:py-4'>
          <svg aria-hidden='true' viewBox='0 0 160 70' preserveAspectRatio='none' className='pointer-events-none absolute bottom-0 right-0 h-full w-1/2 text-white'>
            <path d='M0 70 C 30 66, 45 40, 72 44 S 118 30, 132 14 S 152 2, 160 0 L160 70 Z' fill='currentColor' fillOpacity='0.06' />
            <path d='M20 70 C 48 68, 66 52, 92 54 S 132 40, 160 22 L160 70 Z' fill='currentColor' fillOpacity='0.08' />
          </svg>
          <div className='relative flex flex-wrap items-center justify-between gap-x-3 gap-y-2'>
            <div className='flex min-w-[200px] flex-1 items-center gap-2.5 md:gap-3.5'>
              <div className='flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25 md:h-11 md:w-11'>
                <svg className='h-[18px] w-[18px] md:h-6 md:w-6' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z' />
                </svg>
              </div>
            <div className='min-w-0'>
              <h2 className='truncate text-[15px] font-bold tracking-tight md:text-xl'>
                Add New Fitness Certificate
              </h2>
              <p className='mt-0.5 hidden text-xs text-white/75 sm:block md:text-[13px]'>
                Enter the details for the new fitness certificate.
              </p>
            </div>
            </div>
            <div className='ml-auto flex shrink-0 items-center gap-1.5 md:gap-2'>
              <div className='relative overflow-hidden rounded-xl'>
                <button
                  type='button'
                  disabled={isExtractingFitness}
                  className='flex max-w-full items-center gap-1.5 rounded-xl bg-white px-2.5 py-1.5 text-xs font-semibold text-[#14666b] shadow-sm transition hover:bg-[#e3f5ef] disabled:opacity-60 md:h-10 md:px-4 md:text-sm'
                >
                  {isExtractingFitness ? (
                    <>
                      <svg className='h-4 w-4 animate-spin' fill='none' viewBox='0 0 24 24'>
                        <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4'></circle>
                        <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z'></path>
                      </svg>
                      Extracting
                    </>
                  ) : (
                    <>
                      <svg className='h-4 w-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12'/>
                      </svg>
                      AI Upload
                    </>
                  )}
                </button>
                <input
                  type='file'
                  accept='image/*, application/pdf'
                  disabled={isExtractingFitness}
                  onChange={handleFitnessExtractionUpload}
                  className='absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed'
                />
              </div>
              <button
                type='button'
                onClick={onClose}
                aria-label='Close'
                className='flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-white/90 ring-1 ring-white/25 transition-all duration-200 hover:bg-white/20 hover:text-white md:h-10 md:w-10'
              >
                <svg className='h-4 w-4 md:h-5 md:w-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M6 18L18 6M6 6l12 12' />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {/* Form Content */}
        <form onSubmit={handleSubmit} className='flex flex-col flex-1 overflow-hidden'>
          <div className='min-h-0 flex-1 overflow-y-auto p-4 md:p-5 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#9fd8cb] hover:[&::-webkit-scrollbar-thumb]:bg-[#5fa9a6]'>
          {/* Section 1: Vehicle Details */}
          <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
            <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
              <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>1</span>
              Vehicle Details
            </h3>

            <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2'>
              {/* Date of Work */}
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                  Date of Work
                </label>
                <input
                  type='date'
                  name='date'
                  value={formData.date ? formData.date.split('-').reverse().join('-') : ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) { setFormData(p => ({ ...p, date: '' })); return; }
                    const [y, m, d] = val.split('-');
                    setFormData(p => ({ ...p, date: `${d}-${m}-${y}` }));
                  }}
                  tabIndex="1"
                  className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                />
              </div>

              {/* Vehicle Number */}
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                  Vehicle Number <span className='text-red-500'>*</span>
                </label>
                <div className='relative'>
                  <input
                    type='text'
                    name='vehicleNumber'
                    value={formData.vehicleNumber}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='e.g., CG04AA1234'
                    maxLength='10'
                    tabIndex="2"
                    className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:border-transparent font-mono bg-white ${
                      formData.vehicleNumber && !vehicleValidation.isValid
                        ? 'border-red-500 focus:ring-red-500'
                        : formData.vehicleNumber && vehicleValidation.isValid
                        ? 'border-green-500 focus:ring-[#14666b]/15'
                        : 'border-gray-300 focus:ring-[#14666b]/15'
                    }`}
                    required
                    autoFocus
                  />
                  {fetchingVehicle && (
                    <div className='absolute right-3 top-2.5'>
                      <svg className='animate-spin h-5 w-5 text-[#14666b]' xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'>
                        <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4'></circle>
                        <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z'></path>
                      </svg>
                    </div>
                  )}
                  {!fetchingVehicle && vehicleValidation.isValid && formData.vehicleNumber && !showVehicleDropdown && (
                    <div className='absolute right-3 top-2.5'>
                      <svg className='h-5 w-5 text-green-500' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M5 13l4 4L19 7' />
                      </svg>
                    </div>
                  )}

                  {/* Dropdown for multiple vehicle matches */}
                  {showVehicleDropdown && vehicleMatches.length > 0 && (
                    <div className='absolute z-10 w-full mt-1 bg-white border border-[#c9ede1] rounded-lg shadow-lg max-h-60 overflow-y-auto'>
                      {vehicleMatches.map((vehicle, index) => (
                        <div
                          key={vehicle._id}
                          ref={(el) => (dropdownItemRefs.current[index] = el)}
                          onClick={() => handleVehicleSelect(vehicle)}
                          className={`p-3 cursor-pointer border-b border-gray-100 last:border-b-0 transition ${
                            index === selectedDropdownIndex
                              ? 'bg-[#e3f5ef] border-l-4 border-l-[#14666b]'
                              : 'hover:bg-[#eef8f5]'
                          }`}
                        >
                          <p className={`font-mono font-bold text-sm ${
                            index === selectedDropdownIndex ? 'text-[#0f5559]' : 'text-[#14666b]'
                          }`}>{vehicle.registrationNumber}</p>
                          <p className='text-xs text-gray-700 mt-1'>{vehicle.ownerName}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {vehicleValidation.message && !fetchingVehicle && (
                  <p className={`text-xs mt-1 ${vehicleValidation.isValid ? 'text-green-600' : 'text-red-600'}`}>
                    {vehicleValidation.message}
                  </p>
                )}
                {vehicleError && (
                  <p className='text-xs text-amber-600 mt-1'>{vehicleError}</p>
                )}

                {/* Active fitness warning */}
                {activeFitnessCheck?.loading && formData.vehicleNumber.trim().length >= 4 && (
                  <div className='mt-2 flex items-center gap-1.5 text-amber-700 bg-amber-50 border border-amber-300 rounded-md px-2.5 py-1.5'>
                    <svg className='w-3.5 h-3.5 animate-spin' fill='none' viewBox='0 0 24 24'>
                      <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4' />
                      <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z' />
                    </svg>
                    <span className='text-xs font-medium'>Checking active fitness...</span>
                  </div>
                )}
                {activeFitnessCheck?.exists && (
                  <div className='mt-2 flex items-start gap-1.5 bg-red-50 border border-red-300 rounded-md px-2.5 py-2'>
                    <svg className='w-4 h-4 mt-0.5 shrink-0 text-red-500' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z' />
                    </svg>
                    <div className='text-xs'>
                      <span className='font-semibold text-red-700'>Fitness is Active Already</span>
                      <br />
                      <span className='text-red-600'>
                        Valid from {activeFitnessCheck.validFrom || 'N/A'}
                        {activeFitnessCheck.validTo ? ` · Valid till ${activeFitnessCheck.validTo}` : ''}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Mobile Number */}
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                  Mobile Number
                </label>
                <input
                  type='tel'
                  name='mobileNumber'
                  value={formData.mobileNumber}
                  onChange={handleChange}
                  onKeyDown={handleInputKeyDown}
                  placeholder='10-digit number'
                  maxLength='10'
                  tabIndex="4"
                  className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                />
              </div>
               {/* Owner Name */}
               <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                  Owner Name
                </label>
                <input
                  type='text'
                  name='ownerName'
                  value={formData.ownerName}
                  onChange={handleChange}
                  onKeyDown={handleInputKeyDown}
                  placeholder='Owner Name'
                  tabIndex="3"
                  className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                />
              </div>
            </div>
          </div>

          {/* Section 2: Validity Period */}
          <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
            <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
              <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>2</span>
              Validity Period
            </h3>

            <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2'>
              {/* Valid From */}
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                  Valid From <span className='text-red-500'>*</span>
                </label>
                <input
                  type='text'
                  name='validFrom'
                  value={formData.validFrom}
                  onChange={handleChange}
                  onBlur={handleDateBlur}
                  onKeyDown={handleInputKeyDown}
                  placeholder='DD-MM-YYYY'
                  tabIndex="5"
                  className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                  required
                />
              </div>

              {/* Valid To (Auto-calculated) */}
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                  Valid To <span className='text-xs text-emerald-600'>(Auto-calculated)</span>
                </label>
                <input
                  type='text'
                  name='validTo'
                  value={formData.validTo}
                  onChange={handleChange}
                  onBlur={handleDateBlur}
                  onKeyDown={handleInputKeyDown}
                  placeholder='DD-MM-YYYY'
                  tabIndex="6"
                  className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] bg-emerald-50 text-gray-700'
                />
              </div>
            </div>
          </div>

          {/* Section 3: Payment Information */}
          <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
            <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
              <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>3</span>
              Payment Information
            </h3>

            <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-3'>
              {/* Total Fee */}
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                  Total Fee (₹) <span className='text-red-500'>*</span>
                </label>
                <input
                  type='number'
                  name='totalFee'
                  value={formData.totalFee}
                  onChange={handleChange}
                  onFocus={(e) => e.target.select()}
                  onKeyDown={handleInputKeyDown}
                  tabIndex="6"
                  className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] font-semibold bg-white'
                  required
                />
              </div>

              {/* Paid Amount */}
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                  Paid (₹) <span className='text-red-500'>*</span>
                </label>
                <input
                  type='number'
                  name='paid'
                  value={formData.paid}
                  onChange={handleChange}
                  onFocus={(e) => e.target.select()}
                  onKeyDown={handleInputKeyDown}
                  tabIndex="7"
                  className={`w-full px-3 py-2 border rounded-lg focus:ring-2 font-semibold ${
                    paidExceedsTotal
                      ? 'border-red-500 focus:ring-red-500 bg-red-50'
                      : 'border-gray-300 focus:ring-[#14666b]/15 focus:border-transparent bg-white'
                  }`}
                  required
                />
                {paidExceedsTotal && (
                  <p className='text-xs mt-1 text-red-600 font-semibold'>
                    Paid amount cannot exceed total fee!
                  </p>
                )}
              </div>

              {/* Balance (Auto-calculated) */}
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                  Balance (₹) <span className='text-xs text-gray-500'>(Auto)</span>
                </label>
                <input
                  type='number'
                  name='balance'
                  value={formData.balance}
                  readOnly
                  className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] bg-[#eef8f5] font-semibold text-gray-700'
                />
              </div>
            </div>

            {/* Fee Breakup Section */}
            <div className='mt-5 border-t border-slate-100 pt-5'>
              <div className='flex flex-col md:flex-row md:justify-between md:items-center gap-3 mb-4'>
                <h4 className='text-sm md:text-base font-bold text-gray-800'>Fee Breakup (Optional)</h4>
                <button
                  type='button'
                  onClick={addFeeBreakupItem}
                  className='flex h-9 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#e3f5ef] px-3.5 text-sm font-semibold text-[#14666b] ring-1 ring-[#c9ede1] transition hover:bg-[#c9ede1]'
                >
                  <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                    <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M12 4v16m8-8H4' />
                  </svg>
                  Add Item
                </button>
              </div>

              <div className='space-y-3'>
                {formData.feeBreakup.map((item, index) => (
                  <div key={index} className='grid grid-cols-1 md:grid-cols-12 gap-3 items-center'>
                    <div className='md:col-span-5'>
                      <input
                        type='text'
                        placeholder='Fee name'
                        value={item.name}
                        onChange={(e) => handleFeeBreakupChange(index, 'name', e.target.value)}
                        readOnly={index < 5}
                        className={`w-full px-3 py-2 border rounded-lg text-sm font-semibold ${
                          index < 5
                            ? 'border-[#c9ede1] bg-[#e3f5ef] text-gray-700 cursor-not-allowed'
                            : 'border-gray-300 bg-white focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b]'
                        }`}
                      />
                    </div>
                    <div className='md:col-span-6'>
                      <div className='relative'>
                        <span className='absolute left-3 top-2.5 text-gray-500 font-semibold'>₹</span>
                        <input
                          type='number'
                          placeholder='Amount'
                          value={item.amount}
                          onChange={(e) => handleFeeBreakupChange(index, 'amount', e.target.value)}
                          onKeyDown={handleInputKeyDown}
                          min='0'
                          tabIndex={8 + index}
                          className='w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm font-semibold bg-white'
                        />
                      </div>
                    </div>
                    <div className='md:col-span-1 flex items-center justify-end'>
                      <button
                        type='button'
                        onClick={() => removeFeeBreakupItem(index)}
                        className='p-2 text-[#14666b] hover:bg-[#e3f5ef] rounded-full transition cursor-pointer'
                        title='Remove item'
                      >
                        <svg className='w-5 h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                          <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6' />
                        </svg>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Document Upload */}
            <div className='mt-5 rounded-xl border border-slate-200 bg-slate-50/50 p-4'>
              <h3 className='mb-2 flex items-center gap-2 text-sm font-bold text-slate-800 md:text-base'>
                <svg className='w-5 h-5 text-[#14666b]' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12' />
                </svg>
                Document Upload
              </h3>
              <p className='text-xs text-gray-600 mb-3'>
                Upload the Fitness document manually, or preview the document uploaded via AI.
              </p>
              <input
                type='file'
                accept='image/*, application/pdf'
                className='hidden'
                ref={fitnessManualInputRef}
                onChange={handleFitnessManualUpload}
              />
              {!fitnessDocumentBase64 ? (
                <button
                  type='button'
                  onClick={() => fitnessManualInputRef.current?.click()}
                  className='flex items-center gap-2 px-4 py-2 rounded-lg bg-[#eef8f5] text-[#14666b] text-sm font-bold border-2 border-dashed border-[#9fd8cb] hover:bg-[#e3f5ef] transition-all duration-200'
                >
                  <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                    <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12' />
                  </svg>
                  Manual Upload
                </button>
              ) : (
                <div className='flex flex-col gap-3 md:flex-row md:items-center md:justify-between'>
                  <div className='flex items-center gap-3'>
                    {isPdfDocument ? (
                      <div className='flex h-20 w-20 items-center justify-center rounded-lg border-2 border-red-200 bg-red-50'>
                        <svg className='h-10 w-10 text-red-500' fill='currentColor' viewBox='0 0 20 20'>
                          <path fillRule='evenodd' d='M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z' clipRule='evenodd' />
                        </svg>
                      </div>
                    ) : (
                      <button
                        type='button'
                        onClick={() => setShowDocumentPreview(true)}
                        className='overflow-hidden rounded-lg border-2 border-[#c9ede1] bg-white shadow-sm transition hover:shadow-md'
                      >
                        <img
                          src={fitnessDocumentBase64}
                          alt='Fitness document preview'
                          className='h-20 w-20 object-cover'
                        />
                      </button>
                    )}
                    <div>
                      <p className='text-xs font-semibold uppercase tracking-wide text-[#14666b]'>
                        {isPdfDocument ? 'Uploaded PDF' : 'Uploaded Image'}
                      </p>
                      <p className='mt-1 text-sm font-bold text-[#0f5559]'>
                        {fitnessDocumentName || (isPdfDocument ? 'Fitness Document PDF' : 'Fitness Document Image')}
                      </p>
                    </div>
                  </div>

                  <div className='flex items-center gap-2'>
                    <button
                      type='button'
                      onClick={() => fitnessManualInputRef.current?.click()}
                      className='px-4 py-2 rounded-lg bg-[#eef8f5] text-[#14666b] text-sm font-bold border-2 border-dashed border-[#9fd8cb] hover:bg-[#e3f5ef] transition-all duration-200'
                    >
                      Replace
                    </button>
                    <button
                      type='button'
                      onClick={() => {
                        if (isPdfDocument) {
                          window.open(fitnessDocumentBase64, '_blank', 'noopener,noreferrer');
                          return;
                        }
                        setShowDocumentPreview(true);
                      }}
                      className='px-4 py-2 rounded-lg bg-[#14666b] text-white text-sm font-bold hover:bg-[#14666b] transition-all duration-200'
                    >
                      View
                    </button>
                    <button
                      type='button'
                      onClick={handleFitnessRemoveDocument}
                      className='flex items-center gap-1 px-4 py-2 rounded-lg bg-red-50 text-red-600 text-sm font-bold border-2 border-red-200 hover:bg-red-100 transition-all duration-200'
                    >
                      <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16' />
                      </svg>
                      Remove
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

            {/* Additional Details (Collapsible) */}
            <div className='mt-5 border-t border-slate-100 pt-5'>
            <button
              type='button'
              onClick={() => setShowAdditionalDetails(!showAdditionalDetails)}
              className='group flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition hover:border-[#c9ede1] hover:bg-[#f7fcfb]'
            >
              <span className='text-sm md:text-base font-bold text-slate-800 transition-colors flex items-center gap-2'>
                <svg className='w-4 h-4 text-[#14666b]' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z' />
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M15 12a3 3 0 11-6 0 3 3 0 016 0z' />
                </svg>
                Additional Detail <span className='text-[10px] md:text-xs font-normal text-slate-500'>(Manage Expense & Payment Details)</span>
              </span>
              <div className='flex items-center gap-2'>
                <span className='text-[10px] text-[#14666b] font-semibold bg-[#e3f5ef] px-2 py-0.5 rounded-full'>{showAdditionalDetails ? 'Hide' : 'Show'}</span>
                <svg className={'w-5 h-5 text-[#14666b] transition-transform duration-200 ' + (showAdditionalDetails ? 'rotate-180' : '')} fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 9l-7 7-7-7' />
                </svg>
              </div>
            </button>

            {showAdditionalDetails && (
              <div className='mt-4 space-y-4'>
                {/* Expense Breakdown Section */}
                <div className='rounded-xl border border-slate-200 bg-white p-4'>
                  <div className='flex flex-col items-start md:flex-row md:justify-between md:items-center gap-3 mb-4'>
                    <h3 className='flex items-center gap-3 text-sm font-bold text-slate-800 md:text-base'>
                      <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>5</span>
                      Expense Breakdown
                    </h3>
                    <button
                      type='button'
                      onClick={addExpenseItem}
                      className='self-end md:self-auto inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#e3f5ef] px-3.5 text-xs font-semibold text-[#14666b] ring-1 ring-[#c9ede1] transition hover:bg-[#c9ede1] md:text-sm'
                    >
                      <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M12 4v16m8-8H4' />
                      </svg>
                      Add Expense
                    </button>
                  </div>

                  {expenseItems.length === 0 ? (
                    <p className='text-sm text-gray-500 italic'>No expenses added. Click "Add Expense" to record expenses.</p>
                  ) : (
                    <div className='space-y-3'>
                      {expenseItems.map((item, index) => (
                        <div key={index} className='grid grid-cols-1 md:grid-cols-12 gap-3 items-center'>
                          <div className='md:col-span-3'>
                            <input
                              type='date'
                              value={item.date}
                              onChange={(e) => handleExpenseBreakupChange(index, 'date', e.target.value)}
                              className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm font-semibold'
                            />
                          </div>
                          <div className='md:col-span-3'>
                            <input
                              type='text'
                              placeholder='Expense name (e.g. Fitness, Commission)'
                              value={item.name}
                              onChange={(e) => handleExpenseBreakupChange(index, 'name', e.target.value)}
                              className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm font-semibold'
                            />
                          </div>
                          <div className='md:col-span-2'>
                            <div className='relative'>
                              <span className='absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-semibold'>₹</span>
                              <input
                                type='number'
                                placeholder='Amount'
                                value={item.amount}
                                onChange={(e) => handleExpenseBreakupChange(index, 'amount', e.target.value)}
                                min='0'
                                step='1'
                                className='w-full pl-8 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm font-semibold'
                              />
                            </div>
                          </div>
                          <div className='md:col-span-3'>
                            <input
                              type='text'
                              placeholder='Notes (optional)'
                              value={item.remark || ''}
                              onChange={(e) => handleExpenseBreakupChange(index, 'remark', e.target.value)}
                              className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm'
                            />
                          </div>
                          <div className='md:col-span-1 flex items-center justify-end'>
                            <button
                              type='button'
                              onClick={() => removeExpenseItem(index)}
                              className='p-2 text-red-500 hover:bg-red-50 rounded-full transition'
                              title='Remove expense'
                            >
                              <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16' />
                              </svg>
                            </button>
                          </div>
                        </div>
                      ))}
                      <div className='flex justify-between items-center bg-slate-50 rounded-xl px-4 py-2.5 border border-slate-200'>
                        <span className='text-sm font-bold text-slate-700'>Total Expense</span>
                        <span className='text-lg font-black text-[#0f5559]'>
                          ₹{expenseItems.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Payment Received Breakdown Section */}
                <div className='rounded-xl border border-slate-200 bg-white p-4'>
                  <div className='flex justify-between items-center mb-3'>
                    <h4 className='text-sm md:text-base font-bold text-gray-800'>Payment Received Breakdown (Optional)</h4>
                    <button
                      type='button'
                      onClick={addPaymentReceivedItem}
                      className='flex h-9 items-center gap-1 rounded-xl bg-[#e3f5ef] px-3.5 text-xs font-semibold text-[#14666b] ring-1 ring-[#c9ede1] transition hover:bg-[#c9ede1] md:text-sm'
                    >
                      <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M12 4v16m8-8H4' />
                      </svg>
                      Add Payment
                    </button>
                  </div>

                  {paymentReceived.length === 0 ? (
                    <div className='rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-4 text-center'>
                      <p className='text-sm font-medium text-slate-500'>No payments recorded yet. Click "Add Payment" to add payment received details.</p>
                    </div>
                  ) : (
                    <div className='space-y-2'>
                      {paymentReceived.map((item, index) => (
                        <div key={index} className='grid grid-cols-1 md:grid-cols-12 gap-2 bg-white p-2 rounded-lg border border-[#c9ede1]'>
                          <div className='md:col-span-3'>
                            <input
                              type='date'
                              value={item.date}
                              onChange={(e) => handlePaymentReceivedChange(index, 'date', e.target.value)}
                              className='w-full px-3 py-2 border border-[#9fd8cb] rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm font-semibold'
                            />
                          </div>
                          <div className='md:col-span-2'>
                            <div className='relative'>
                              <span className='absolute left-3 top-2.5 text-gray-500 font-semibold'>₹</span>
                              <input
                                type='number'
                                placeholder='Amount'
                                value={item.amount}
                                onChange={(e) => handlePaymentReceivedChange(index, 'amount', e.target.value)}
                                min='0'
                                className='w-full pl-8 pr-3 py-2 border border-[#9fd8cb] rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm font-semibold'
                              />
                            </div>
                          </div>
                          <div className='md:col-span-2'>
                            <select
                              value={item.paymentMode}
                              onChange={(e) => handlePaymentReceivedChange(index, 'paymentMode', e.target.value)}
                              className='w-full px-3 py-2 border border-[#9fd8cb] rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm font-semibold bg-white'
                            >
                              <option value='Cash'>Cash</option>
                              <option value='Bank'>Bank</option>
                              <option value='UPI'>UPI</option>
                            </select>
                          </div>
                            <div className='md:col-span-2'>
                              <select
                                value={item.receivedBy}
                                onChange={(e) => handlePaymentReceivedChange(index, 'receivedBy', e.target.value)}
                                className='w-full px-3 py-2 border border-[#9fd8cb] rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm font-semibold bg-white'
                              >
                                <option value='' disabled>Payment Received By</option>
                                {employees?.filter(e => e.isActive !== false).map(emp => (
                                  <option key={emp._id} value={emp.name}>{emp.name}</option>
                                ))}
                              </select>
                            </div>
                          <div className='md:col-span-2'>
                            <input
                              type='text'
                              placeholder='Notes (optional)'
                              value={item.remark || ''}
                              onChange={(e) => handlePaymentReceivedChange(index, 'remark', e.target.value)}
                              className='w-full px-3 py-2 border border-[#9fd8cb] rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm'
                            />
                          </div>
                          <div className='md:col-span-1 flex items-center justify-center'>
                            <button
                              type='button'
                              onClick={() => removePaymentReceivedItem(index)}
                              className='p-2 text-red-600 hover:bg-red-100 rounded-lg transition'
                              title='Remove this payment'
                            >
                              <svg className='w-5 h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16' />
                              </svg>
                            </button>
                          </div>
                        </div>
                      ))}
                      <div className='flex flex-col items-end w-full'>
                        <div className='flex justify-end items-center bg-[#e3f5ef] p-2 rounded-lg border border-[#9fd8cb] w-full md:w-auto'>
                          <span className='text-sm font-bold text-gray-800'>Total Received: </span>
                          <span className='text-sm font-bold text-[#14666b] ml-2'>
                            ₹{paymentReceived.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0).toLocaleString('en-IN')}
                          </span>
                        </div>
                        {paymentReceived.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0) > (parseFloat(formData.totalFee) || 0) && (
                          <p className='text-xs text-red-600 font-semibold mt-1'>
                            Total received cannot exceed total fee (₹{formData.totalFee || 0})
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
            </div>
          </div>

          <div className='flex shrink-0 flex-col items-center justify-between gap-3 border-t border-slate-200/80 bg-white px-4 py-3 shadow-[0_-8px_20px_-16px_rgba(15,23,42,0.35)] md:flex-row md:px-5'>
            <div className='hidden text-xs text-slate-500 sm:block'>
              <kbd className='rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-600'>Ctrl+Enter</kbd> to submit quickly
            </div>

            <div className='flex w-full gap-2 md:w-auto md:gap-3'>
              <button
                type='button'
                onClick={onClose}
                className='flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 md:h-11 md:flex-none md:px-5 md:text-sm'
              >
                Cancel
              </button>

              <button
                type='submit'
                disabled={isSubmitting}
                onClick={() => document.querySelector('form').requestSubmit()}
                className='flex h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#14666b] px-5 text-xs font-bold text-white shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition hover:-translate-y-px hover:bg-[#0f5559] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#14666b]/20 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 md:h-11 md:flex-none md:px-6 md:text-sm'
              >
                {isSubmitting ? (
                  <>
                    <svg className='animate-spin h-5 w-5 text-white' xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'>
                      <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4'></circle>
                      <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z'></path>
                    </svg>
                    Adding...
                  </>
                ) : (
                  <>
                    <svg className='w-4 h-4 md:w-5 md:h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M5 13l4 4L19 7' />
                    </svg>
                    Add Fitness
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
      {scanningFile && (
        <DocumentScannerPreview
          file={scanningFile}
          onCancel={() => setScanningFile(null)}
          onConfirm={handleScannerConfirm}
        />
      )}
      <ImageViewer
        isOpen={showDocumentPreview}
        onClose={() => setShowDocumentPreview(false)}
        imageUrl={fitnessDocumentBase64}
        title='Fitness Document Preview'
      />
    </div>
  );
};

export default AddFitnessModal;
