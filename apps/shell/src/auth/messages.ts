export const messages = {
  login: "Sign in",
  mobile: "Mobile number",
  password: "Password",
  captcha: "Captcha answer",
  refreshCaptcha: "Refresh captcha",
  reloadQuestion: "Reload captcha",
  forgotPin: "Forgot sign-in PIN?",
  forgotPassword: "Forgot password?",
  expired: "Your session has expired. Please sign in again.",
  sessionReplaced: "You were signed out because your account signed in on another device.",
  pendingTimeout: "Your sign-in timed out. Please sign in again.",
  otpLimit: "You have reached the OTP limit for this sign-in. Please sign in again.",
  loggedOut: "You have signed out.",
  otp: "Verify OTP",
  pin: "Verify sign-in PIN",
  otpCode: "OTP code",
  pinCode: "Sign-in PIN",
  verify: "Verify",
  chooseTitle: "Verify your sign-in",
  chooseMethod: "Choose how to verify this sign-in.",
  useOtp: "Send SMS OTP",
  usePin: "Use sign-in PIN",
  changeMethod: "Choose another method",
  setup: "Finish account setup",
  setPin: "Set sign-in PIN",
  setTpin: "Set transaction PIN (TPIN)",
  newPin: "New sign-in PIN",
  newTpin: "New transaction PIN (TPIN)",
  pinHelp: "Choose a 6-digit sign-in PIN.",
  weakPinHint: "Avoid repeated or consecutive digits such as 111111 or 123456.",
  tpinHelp:
    "Choose a 6-digit transaction PIN (TPIN), different from your sign-in PIN. You will enter it for every transaction.",
  passwordChange: "Change password",
  currentPassword: "Current password",
  newPassword: "New password",
  logout: "Sign out",
  passwordRecovery: "Recover password",
  captchaImageAlt: "Captcha image, enter the digits shown",
};

export const signInMessages = {
  en: {
    ...messages,
    description: "Use your registered mobile number to continue.",
    signInAgain: "Sign in again",
    changeNumber: "Change number",
    showPassword: "Show password",
    hidePassword: "Hide password",
  },
  hi: {
    login: "साइन इन करें",
    description: "आगे बढ़ने के लिए अपना पंजीकृत मोबाइल नंबर इस्तेमाल करें।",
    mobile: "मोबाइल नंबर",
    password: "पासवर्ड",
    signInAgain: "फिर से साइन इन करें",
    changeNumber: "नंबर बदलें",
    showPassword: "पासवर्ड दिखाएँ",
    hidePassword: "पासवर्ड छिपाएँ",
    captcha: "कैप्चा का जवाब",
    captchaImageAlt: "कैप्चा छवि, दिखाए गए अंक दर्ज करें",
    refreshCaptcha: "कैप्चा रीफ़्रेश करें",
    reloadQuestion: "कैप्चा दोबारा लोड करें",
    forgotPassword: "पासवर्ड भूल गए?",
    expired: "आपका सत्र समाप्त हो गया है। फिर से साइन इन करें।",
    sessionReplaced:
      "आपका खाता किसी अन्य डिवाइस पर साइन इन होने के कारण आपको साइन आउट कर दिया गया है।",
    pendingTimeout: "साइन इन का समय समाप्त हो गया है। फिर से साइन इन करें।",
    otpLimit: "इस साइन इन के लिए OTP की सीमा पूरी हो गई है। फिर से साइन इन करें।",
    loggedOut: "आपने साइन आउट कर लिया है।",
  },
} as const;

export const credentialMessages = {
  en: {
    setupLabels: {
      password_change: messages.password,
      pin_setup: messages.pinCode,
      tpin_setup: "Transaction PIN (TPIN)",
    },
    confirmPin: "Confirm sign-in PIN",
    confirmTpin: "Confirm transaction PIN (TPIN)",
    proofType: "Proof type",
    webPin: "Web PIN",
    recoveryPinType: "Web PIN or TPIN",
    passwordRecoveryHint:
      "After OTP verification, use your Web PIN or TPIN and either your PAN or date of birth.",
    recoverySupport: "Contact support",
    pan: "PAN",
    dateOfBirth: "Date of birth",
  },
  hi: {
    setupLabels: {
      password_change: signInMessages.hi.password,
      pin_setup: "साइन-इन PIN",
      tpin_setup: "लेन-देन PIN (TPIN)",
    },
    confirmPin: "साइन-इन PIN की पुष्टि करें",
    confirmTpin: "लेन-देन PIN (TPIN) की पुष्टि करें",
    proofType: "प्रमाण का प्रकार",
    webPin: "वेब PIN",
    recoveryPinType: "वेब PIN या TPIN",
    passwordRecoveryHint: "OTP सत्यापन के बाद अपना वेब PIN या TPIN और पैन या जन्म तिथि दर्ज करें।",
    recoverySupport: "सहायता से संपर्क करें",
    pan: "पैन",
    dateOfBirth: "जन्म तिथि",
  },
} as const;

export const termsMessages = {
  en: {
    title: "Accept the terms of use",
    description:
      "Read and accept the terms of use to continue. We record the version and the time.",
    updated:
      "The terms of use have changed. Read and accept the new version to continue. We record the version and the time.",
    read: "Read the terms of use (opens in a new tab)",
    version: "Version",
    accept: "I agree and continue",
    loading: "Checking the terms of use…",
  },
  hi: {
    title: "उपयोग की शर्तें स्वीकार करें",
    description:
      "आगे बढ़ने के लिए उपयोग की शर्तें पढ़ें और स्वीकार करें। हम संस्करण और समय दर्ज करते हैं।",
    updated:
      "उपयोग की शर्तें बदल गई हैं। आगे बढ़ने के लिए नया संस्करण पढ़ें और स्वीकार करें। हम संस्करण और समय दर्ज करते हैं।",
    read: "उपयोग की शर्तें पढ़ें (नए टैब में खुलेगा)",
    version: "संस्करण",
    accept: "मैं सहमत हूँ, आगे बढ़ें",
    loading: "उपयोग की शर्तें जाँची जा रही हैं…",
  },
} as const;
