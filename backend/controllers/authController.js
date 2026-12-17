const User = require('../models/User')
const Employee = require('../models/Employee')
const jwt = require('jsonwebtoken')
const bcrypt = require('bcryptjs')
const fs = require('fs')
const path = require('path')

// Directory where user profile pictures are stored
const profilePicturesDir = path.join(__dirname, '..', 'uploads', 'profile-pictures')
if (!fs.existsSync(profilePicturesDir)) {
  fs.mkdirSync(profilePicturesDir, { recursive: true })
}

// Helper to delete a profile picture file for a user
const deleteProfilePictureFile = (profileImage) => {
  try {
    if (!profileImage) return
    const filename = path.basename(profileImage)
    const filePath = path.join(profilePicturesDir, filename)
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath)
    }
  } catch (error) {
    console.error('Error deleting profile picture:', error)
  }
}

// Helper function to validate mobile number
const isValidMobile = (mobile) => {
  return /^[0-9]{10}$/.test(mobile)
}

// Helper function to validate email
const isValidEmail = (email) => {
  return /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/.test(email)
}

// Login user (using email or mobile + password)
exports.login = async (req, res) => {
  try {
    const { identifier, password } = req.body

    // Validate input
    if (!identifier || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide email or mobile number and password'
      })
    }

    // Validate password length
    if (password.length < 4) {
      return res.status(400).json({
        success: false,
        message: 'Invalid credentials'
      })
    }

    // Find user by email or mobile
    let user
    const trimmedIdentifier = identifier.trim()

    // Check if identifier is an email or mobile number
    if (trimmedIdentifier.includes('@')) {
      // Validate email format
      if (!isValidEmail(trimmedIdentifier)) {
        return res.status(400).json({
          success: false,
          message: 'Please provide a valid email address'
        })
      }
      user = await User.findOne({ email: trimmedIdentifier.toLowerCase() })
    } else {
      // Validate mobile format
      if (!isValidMobile(trimmedIdentifier)) {
        return res.status(400).json({
          success: false,
          message: 'Please provide a valid 10-digit mobile number'
        })
      }
      user = await User.findOne({ mobile1: trimmedIdentifier })
    }


    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      })
    }

    // Verify password
    let isPasswordValid = await user.comparePassword(password)

    if (!isPasswordValid) {
      if (user.password === password) {
        // Plaintext fallback (due to bug)
        isPasswordValid = true
        // Auto-fix: hash and save
        const salt = await bcrypt.genSalt(10)
        user.password = await bcrypt.hash(password, salt)
        await user.save()
      } else {
        return res.status(401).json({
          success: false,
          message: 'Invalid credentials'
        })
      }
    }

    const loginAt = new Date()

    // Update login/activity timestamps (using updateOne to avoid triggering pre-save hooks)
    await User.updateOne({ _id: user._id }, { lastLogin: loginAt, lastActivity: loginAt })
    user.lastLogin = loginAt
    user.lastActivity = loginAt

    // Generate JWT token
    const token = jwt.sign(
      {
        id: user._id,
        mobile1: user.mobile1,
        mobile2: user.mobile2,
        email: user.email,
        name: user.name,
        type: 'user',
        isActive: user.isActive
      },
      process.env.JWT_SECRET || 'your-secret-key-change-this-in-production',
      { expiresIn: '30d' }
    )

    // Set token in HTTP-only cookie
    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
    })

    res.json({
      success: true,
      message: 'Login successful',
      data: {
        user: {
          id: user._id,
          name: user.name,
          mobile1: user.mobile1,
          mobile2: user.mobile2,
          email: user.email,
          address: user.address,
          state: user.state,
          rto: user.rto,
          profileImage: user.profileImage || null,
          isActive: user.isActive,
          planType: user.planType || 'yearly',
          subscriptionExpiresAt: user.subscriptionExpiresAt,
          features: user.features || {},
          rcSearchLimit: user.rcSearchLimit || 0,
          rcSearchCount: user.rcSearchCount || 0,
          rcSearchRemaining: Math.max(0, (user.rcSearchLimit || 0) - (user.rcSearchCount || 0)),
          lastLogin: user.lastLogin,
          lastActivity: user.lastActivity
        }
      }
    })
  } catch (error) {
    console.error('Login error:', error)
    res.status(500).json({
      success: false,
      message: 'An error occurred during login. Please try again.'
    })
  }
}

// Staff Login (using mobile + password)
exports.staffLogin = async (req, res) => {
  try {
    const { identifier, password } = req.body

    if (!identifier || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide mobile number and password'
      })
    }

    const trimmedIdentifier = identifier.trim()

    const employee = await Employee.findOne({ mobile: trimmedIdentifier })

    if (!employee) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      })
    }

    if (!employee.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Your account has been deactivated. Please contact admin.'
      })
    }

    let isPasswordValid = await employee.comparePassword(password)
    if (!isPasswordValid) {
      if (employee.password === password) {
        // Plaintext fallback: hash it once and store it with updateOne. employee.save() would run the
        // Employee pre-save hook, which hashes the already-hashed value again and locks the staff out.
        isPasswordValid = true
        const salt = await bcrypt.genSalt(10)
        await Employee.updateOne({ _id: employee._id }, { password: await bcrypt.hash(password, salt) })
      } else {
        return res.status(401).json({
          success: false,
          message: 'Invalid credentials'
        })
      }
    }

    const loginAt = new Date()
    await Employee.updateOne({ _id: employee._id }, { lastLogin: loginAt, lastActivity: loginAt })
    employee.lastLogin = loginAt
    employee.lastActivity = loginAt

    // Resolve adminId - use the stored one or find the first admin in the DB
    let adminId = employee.adminId ? employee.adminId.toString() : null
    let adminFeatures = {}
    let adminPlan = {}
    if (!adminId) {
      const adminUser = await User.findOne({}).select('_id features planType subscriptionExpiresAt').lean()
      adminId = adminUser ? adminUser._id.toString() : null
      adminFeatures = adminUser?.features || {}
      adminPlan = adminUser || {}
      // Save for future logins so subsequent logins are instant
      if (adminId) await Employee.updateOne({ _id: employee._id }, { adminId })
    } else {
      const adminUser = await User.findById(adminId).select('features planType subscriptionExpiresAt').lean()
      adminFeatures = adminUser?.features || {}
      adminPlan = adminUser || {}
    }

    const token = jwt.sign(
      {
        id: employee._id,
        adminId: adminId,
        mobile: employee.mobile,
        name: employee.name,
        type: 'staff',
        permissions: employee.permissions,
        sections: employee.sections
      },
      process.env.JWT_SECRET || 'your-secret-key-change-this-in-production',
      { expiresIn: '30d' }
    )

    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
    })

    res.json({
      success: true,
      message: 'Staff login successful',
      data: {
        user: {
          id: employee._id,
          name: employee.name,
          mobile: employee.mobile,
          type: 'staff',
          permissions: employee.permissions,
          sections: employee.sections,
          features: adminFeatures,
          // The owner's plan, so staff see the subscription expiry notice too
          planType: adminPlan.planType || 'yearly',
          subscriptionExpiresAt: adminPlan.subscriptionExpiresAt,
          isActive: employee.isActive,
          lastLogin: employee.lastLogin,
          lastActivity: employee.lastActivity
        }
      }
    })
  } catch (error) {
    console.error('Staff login error:', error)
    res.status(500).json({
      success: false,
      message: 'An error occurred during staff login'
    })
  }
}

// Let an authenticated admin access a user account from the public frontend for testing.
exports.adminAccessLogin = async (req, res) => {
  try {
    const { token: accessToken } = req.body

    if (!accessToken) {
      return res.status(400).json({
        success: false,
        message: 'Access token is required'
      })
    }

    const decoded = jwt.verify(
      accessToken,
      process.env.JWT_SECRET || 'your-secret-key-change-this-in-production'
    )

    if (decoded.type !== 'admin_user_access' || decoded.purpose !== 'admin_user_access') {
      return res.status(401).json({
        success: false,
        message: 'Invalid access token'
      })
    }

    const user = await User.findById(decoded.id).select('-password')

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      })
    }

    const loginAt = new Date()
    await User.updateOne({ _id: user._id }, { lastLogin: loginAt, lastActivity: loginAt })
    user.lastLogin = loginAt
    user.lastActivity = loginAt

    const token = jwt.sign(
      {
        id: user._id,
        mobile1: user.mobile1,
        mobile2: user.mobile2,
        email: user.email,
        name: user.name,
        type: 'user',
        isActive: user.isActive,
        accessedByAdmin: decoded.adminId
      },
      process.env.JWT_SECRET || 'your-secret-key-change-this-in-production',
      { expiresIn: '30d' }
    )

    res.cookie('token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000
    })

    res.json({
      success: true,
      message: 'Access granted',
      data: {
        user: {
          id: user._id,
          name: user.name,
          mobile1: user.mobile1,
          mobile2: user.mobile2,
          email: user.email,
          address: user.address,
          state: user.state,
          rto: user.rto,
          billName: user.billName,
          billDescription: user.billDescription,
          profileImage: user.profileImage || null,
          type: 'user',
          isActive: user.isActive,
          planType: user.planType || 'yearly',
          subscriptionExpiresAt: user.subscriptionExpiresAt,
          features: user.features || {},
          rcSearchLimit: user.rcSearchLimit || 0,
          rcSearchCount: user.rcSearchCount || 0,
          rcSearchRemaining: Math.max(0, (user.rcSearchLimit || 0) - (user.rcSearchCount || 0)),
          lastLogin: user.lastLogin,
          lastActivity: user.lastActivity
        }
      }
    })
  } catch (error) {
    console.error('Admin access login error:', error)

    if (error.name === 'TokenExpiredError' || error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        success: false,
        message: 'Access token has expired or is invalid'
      })
    }

    res.status(500).json({
      success: false,
      message: 'An error occurred while granting access'
    })
  }
}

// Get current user profile
exports.getProfile = async (req, res) => {
  try {
    if (req.user.type === 'staff') {
      // Use staffId (original employee _id preserved in middleware)
      const employeeId = req.user.staffId || req.user.id
      const employee = await Employee.findById(employeeId).select('-password')
      if (!employee) {
        return res.status(404).json({ success: false, message: 'Staff profile not found' })
      }
      if (!employee.isActive) {
        return res.status(403).json({ success: false, message: 'Your account has been deactivated' })
      }
      const activityAt = new Date()
      await Employee.updateOne({ _id: employee._id }, { lastActivity: activityAt })
      employee.lastActivity = activityAt
      const adminUser = await User.findById(employee.adminId || req.user.adminId).select('features rcSearchLimit rcSearchCount planType subscriptionExpiresAt').lean()
      return res.json({
        success: true,
        data: {
          user: {
            id: employee._id,
            name: employee.name,
            mobile: employee.mobile,
            type: 'staff',
            permissions: employee.permissions,
            sections: employee.sections,
            features: adminUser?.features || {},
            planType: adminUser?.planType || 'yearly',
            subscriptionExpiresAt: adminUser?.subscriptionExpiresAt,
            rcSearchLimit: adminUser?.rcSearchLimit || 0,
            rcSearchCount: adminUser?.rcSearchCount || 0,
            rcSearchRemaining: Math.max(0, (adminUser?.rcSearchLimit || 0) - (adminUser?.rcSearchCount || 0)),
            isActive: employee.isActive,
            lastLogin: employee.lastLogin,
            lastActivity: employee.lastActivity
          }
        }
      })
    }

    const user = await User.findById(req.user.id).select('-password')

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      })
    }

    const activityAt = new Date()
    await User.updateOne({ _id: user._id }, { lastActivity: activityAt })
    user.lastActivity = activityAt

    res.json({
      success: true,
      data: {
        user: {
          id: user._id,
          name: user.name,
          mobile1: user.mobile1,
          mobile2: user.mobile2,
          email: user.email,
          address: user.address,
          state: user.state,
          rto: user.rto,
          billName: user.billName,
          billDescription: user.billDescription,
          profileImage: user.profileImage || null,
          planType: user.planType || 'yearly',
          subscriptionExpiresAt: user.subscriptionExpiresAt,
          monthlyPrice: user.monthlyPrice,
          type: 'user',
          isActive: user.isActive,
          features: user.features || {},
          rcSearchLimit: user.rcSearchLimit || 0,
          rcSearchCount: user.rcSearchCount || 0,
          rcSearchRemaining: Math.max(0, (user.rcSearchLimit || 0) - (user.rcSearchCount || 0)),
          lastLogin: user.lastLogin,
          lastActivity: user.lastActivity
        }
      }
    })
  } catch (error) {
    console.error('Get profile error:', error)
    res.status(500).json({
      success: false,
      message: 'An error occurred while fetching profile'
    })
  }
}

// Logout user
exports.logout = async (req, res) => {
  // Clear the token cookie
  res.clearCookie('token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax'
  })

  res.json({
    success: true,
    message: 'Logged out successfully'
  })
}

// Change Password
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Current password and new password are required' })
    }

    if (newPassword.length < 4) {
      return res.status(400).json({ success: false, message: 'New password must be at least 4 characters long' })
    }

    let account;
    if (req.user.type === 'staff') {
      const employeeId = req.user.staffId || req.user.id
      account = await Employee.findById(employeeId)
    } else {
      account = await User.findById(req.user.id)
    }

    if (!account) {
      return res.status(404).json({ success: false, message: 'Account not found' })
    }

    const isMatch = await account.comparePassword(currentPassword)
    if (!isMatch) {
      // Small fallback: if the current password was saved in plaintext due to the bug, it won't match bcrypt.compare.
      // We can check if the current password exactly equals the stored string as a bailout, so the user isn't permanently locked out.
      if (account.password !== currentPassword) {
        return res.status(400).json({ success: false, message: 'Incorrect current password' })
      }
    }

    const salt = await bcrypt.genSalt(10)
    account.password = await bcrypt.hash(newPassword, salt)
    await account.save()

    res.json({ success: true, message: 'Password updated successfully' })
  } catch (error) {
    console.error('Change password error:', error)
    res.status(500).json({ success: false, message: 'An error occurred while changing password' })
  }
}

// Update user settings (features the user can control themselves)
exports.updateSettings = async (req, res) => {
  try {
    const { features } = req.body

    if (!features || typeof features !== 'object') {
      return res.status(400).json({ success: false, message: 'Features object is required' })
    }

    const user = await User.findById(req.user.id)
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' })
    }

    // Only allow updating user-controllable features
    user.features = user.features || {}
    if (features.autoCreateRC !== undefined) {
      user.features.autoCreateRC = features.autoCreateRC === true
    }
    if (features.expandAdditionalDetails !== undefined) {
      user.features.expandAdditionalDetails = features.expandAdditionalDetails === true
    }

    await user.save()

    res.json({
      success: true,
      message: 'Settings updated successfully',
      data: { features: user.features }
    })
  } catch (error) {
    console.error('Update settings error:', error)
    res.status(500).json({ success: false, message: 'An error occurred while updating settings' })
  }
}

const PAYMENT_FIELDS = ['accountHolderName', 'bankName', 'accountNumber', 'ifsc', 'branch', 'upiId']
const businessAndPayment = (user) => ({
  business: {
    name: user.name || '',
    billName: user.billName || '',
    billDescription: user.billDescription || '',
    address: user.address || '',
    mobile1: user.mobile1 || '',
    mobile2: user.mobile2 || '',
    email: user.email || ''
  },
  paymentDetails: {
    ...Object.fromEntries(PAYMENT_FIELDS.map((k) => [k, user.paymentDetails?.[k] || ''])),
    showOnQuotation: user.paymentDetails?.showOnQuotation !== false
  }
})

// Business and payment details printed on quotations. Staff get their owner's (req.user.id is the owner).
exports.getPaymentDetails = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('name billName billDescription address mobile1 mobile2 email paymentDetails').lean()
    if (!user) return res.status(404).json({ success: false, message: 'User not found' })
    res.json({ success: true, data: businessAndPayment(user) })
  } catch (error) {
    console.error('Get payment details error:', error)
    res.status(500).json({ success: false, message: 'Failed to load payment details' })
  }
}

exports.updatePaymentDetails = async (req, res) => {
  try {
    if (req.user.type === 'staff') {
      return res.status(403).json({ success: false, message: 'Only the account owner can change payment details' })
    }
    const next = Object.fromEntries(PAYMENT_FIELDS.map((k) => [k, String(req.body[k] || '').trim()]))
    next.ifsc = next.ifsc.toUpperCase()
    next.accountNumber = next.accountNumber.replace(/\s+/g, '')
    if (next.accountNumber && !/^\d{6,18}$/.test(next.accountNumber)) {
      return res.status(400).json({ success: false, message: 'Account number must be 6 to 18 digits' })
    }
    if (next.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(next.ifsc)) {
      return res.status(400).json({ success: false, message: 'IFSC code looks wrong (e.g. SBIN0001234)' })
    }
    if (next.upiId && !/^[\w.-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/.test(next.upiId)) {
      return res.status(400).json({ success: false, message: 'UPI ID looks wrong (e.g. name@okaxis)' })
    }
    next.showOnQuotation = req.body.showOnQuotation !== false

    const user = await User.findByIdAndUpdate(req.user.id, { $set: { paymentDetails: next } }, { new: true })
      .select('name billName billDescription address mobile1 mobile2 email paymentDetails').lean()
    if (!user) return res.status(404).json({ success: false, message: 'User not found' })
    res.json({ success: true, message: 'Payment details saved', data: businessAndPayment(user) })
  } catch (error) {
    console.error('Update payment details error:', error)
    res.status(500).json({ success: false, message: 'Failed to save payment details' })
  }
}

// Upload / change profile picture (base64 image, max 5MB)
exports.uploadProfilePicture = async (req, res) => {
  try {
    const { imageData } = req.body

    if (!imageData) {
      return res.status(400).json({ success: false, message: 'Image data is required' })
    }

    // Validate base64 format - images only (no PDFs for profile pictures)
    const imageFormatRegex = /^data:image\/(jpeg|jpg|png|webp);base64,/
    const imageMatch = imageData.match(imageFormatRegex)

    if (!imageMatch) {
      return res.status(400).json({
        success: false,
        message: 'Only JPG, JPEG, PNG and WebP image formats are accepted'
      })
    }

    const fileFormat = imageMatch[1] === 'jpeg' ? 'jpg' : imageMatch[1]
    const fileExtension = fileFormat

    const base64Data = imageData.replace(/^data:image\/[a-z]+;base64,/, '')
    const buffer = Buffer.from(base64Data, 'base64')

    const fileSizeInMB = buffer.length / (1024 * 1024)
    if (fileSizeInMB > 5) {
      return res.status(400).json({
        success: false,
        message: `File size (${fileSizeInMB.toFixed(2)}MB) exceeds the 5MB limit`
      })
    }

    const user = await User.findById(req.user.id)
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' })
    }

    // Delete the old profile picture before saving the new one
    deleteProfilePictureFile(user.profileImage)

    const filename = `profile-${user._id}-${Date.now()}.${fileExtension}`
    const filePath = path.join(profilePicturesDir, filename)
    fs.writeFileSync(filePath, buffer)

    user.profileImage = `/uploads/profile-pictures/${filename}`
    await user.save()

    res.json({
      success: true,
      message: 'Profile picture uploaded successfully',
      data: { profileImage: user.profileImage }
    })
  } catch (error) {
    console.error('Upload profile picture error:', error)
    res.status(500).json({ success: false, message: 'An error occurred while uploading profile picture' })
  }
}

// Remove profile picture
exports.removeProfilePicture = async (req, res) => {
  try {
    const user = await User.findById(req.user.id)
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' })
    }

    deleteProfilePictureFile(user.profileImage)
    user.profileImage = null
    await user.save()

    res.json({
      success: true,
      message: 'Profile picture removed successfully',
      data: { profileImage: null }
    })
  } catch (error) {
    console.error('Remove profile picture error:', error)
    res.status(500).json({ success: false, message: 'An error occurred while removing profile picture' })
  }
}
