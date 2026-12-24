import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { and, eq } from "drizzle-orm";
import { loadConfig } from "../../../platform/config.js";
import { createDatabase } from "../../../platform/db.js";
import { messages as catalogueMessages } from "../../../platform/messages/catalogue.js";
import { sha256Hex } from "../auth.js";
import { i18nLocales, i18nPacks } from "../schema.js";
import {
  ADMIN_SEED_EN,
  ADMIN_SEED_HI,
  KYC_SEED_EN,
  KYC_SEED_HI,
} from "./admin-kyc-seed.js";
import { PORTAL_SEED_EN, PORTAL_SEED_HI } from "./portal-seed.js";

interface SeedLocale {
  tag: string;
  englishName: string;
  nativeName: string;
  script: string;
  direction: "ltr" | "rtl";
  fallbackChain: string[];
  minCompleteness: number;
  status: "draft" | "enabled" | "disabled";
}

const SEED_LOCALES: readonly SeedLocale[] = [
  {
    tag: "en",
    englishName: "English",
    nativeName: "English",
    script: "Latn",
    direction: "ltr",
    fallbackChain: [],
    minCompleteness: 100,
    status: "enabled",
  },
  {
    tag: "hi",
    englishName: "Hindi",
    nativeName: "हिन्दी",
    script: "Deva",
    direction: "ltr",
    fallbackChain: ["en"],
    minCompleteness: 80,
    status: "enabled",
  },
];

/** @public Read as text by scripts/check-i18n-keys.mjs. */
export const SEED_CHROME_EN: Record<string, string> = {
  "sdk.chrome.continue": "Continue",
  "sdk.chrome.back": "Back",
  "sdk.chrome.cancel": "Cancel",
  "sdk.chrome.close": "Close",
  "sdk.chrome.retry": "Try again",
  "sdk.chrome.copy": "Copy",
  "sdk.chrome.copied": "Copied",
  "sdk.chrome.loading": "Loading...",
  "sdk.chrome.typeInEnglish": "Type in English",
  "sdk.chrome.permission.allow": "Continue",
  "sdk.chrome.permission.openSettings": "Open settings",
  "sdk.chrome.permission.deniedTitle": "Permission required",
  "sdk.chrome.permission.deniedBody": "Please allow the requested permission to continue.",
  "sdk.chrome.permission.permanentlyDeniedBody":
    "Permission was permanently denied. Enable it in app settings and return here.",
  "sdk.chrome.outcome.successTitle": "Completed",
  "sdk.chrome.outcome.pendingTitle": "Pending",
  "sdk.chrome.outcome.failedTitle": "Request failed",
  "sdk.chrome.outcome.reversedTitle": "Reversed",
  "sdk.chrome.show": "Show",
  "sdk.chrome.hide": "Hide",
  "sdk.chrome.details": "Details",
  "sdk.chrome.recent": "Recent",
  "sdk.chrome.clear": "Clear",
  "sdk.chrome.searchPlaceholder": "Search…",
  "sdk.chrome.noMatchingOptions": "No matching options",
  "sdk.chrome.closeSheet": "Close sheet",
  "sdk.attendance.error.mocked": "Mock location detected. Turn off any fake-GPS app and try again.",
  "sdk.attendance.error.outsideGeofence": "You are outside the allowed attendance area.",
  "sdk.attendance.error.locationStale":
    "Your location is missing or out of date. Get a fresh location and try again.",
  "sdk.attendance.error.retakeSelfie": "The selfie could not be verified. Please retake it.",
  "sdk.attendance.freshLocation": "Get fresh location",
  "sdk.attendance.retakeSelfie": "Retake selfie",
  "sdk.attendance.recorded": "Your attendance has been recorded.",
  "sdk.attendance.alreadyRecorded": "Attendance is already recorded.",
  "sdk.attendance.atTime": "at {time}",
  "sdk.attendance.doneTitle": "Attendance already marked",
  "sdk.attendance.doneToday": "You have already checked in and checked out today.",
  "sdk.attendance.checkInTime": "Check-in",
  "sdk.attendance.checkOutTime": "Check-out",
  "sdk.attendance.done": "Done",
  // Location module chrome strings
  "sdk.location.disclosure.title": "Location access required",
  "sdk.location.disclosure.body":
    "This app collects your precise device location while in use for: {features}. Your coordinates are sent with requests for verification and audit. Background location is never collected unless you explicitly start day tracking.",
  "sdk.location.disclosure.allow": "Continue",
  "sdk.location.disclosure.dismiss": "Not now",
  "sdk.location.permission.title": "Allow location permission",
  "sdk.location.permission.deniedBody":
    "Location permission was denied. Allow access to continue.",
  "sdk.location.permission.permanentBody":
    "Location permission was permanently denied. Enable it in app settings and return here.",
  "sdk.location.approximate.title": "Precise location required",
  "sdk.location.approximate.body":
    "Approximate location is enabled, but this step requires precise GPS location. Update location accuracy in app settings.",
  "sdk.location.servicesOff.title": "Turn on location services",
  "sdk.location.servicesOff.body":
    "Device location (GPS) is turned off. Enable location services to continue.",
  "sdk.location.servicesOff.action": "Open location settings",
  "sdk.location.mock.title": "Mock location detected",
  "sdk.location.mock.body":
    "Turn off mock location / GPS spoofing apps and check again to continue.",
  "sdk.location.mock.recheck": "Check again",
  "sdk.location.mock.exit": "Exit",
  "sdk.location.acquiring": "Acquiring location...",
  "sdk.location.unavailable.title": "Location unavailable",
  "sdk.location.unavailable.body":
    "Could not get a location fix in time. Check GPS signal and try again.",
  "sdk.location.nearby.title": "Select nearby place",
  "sdk.location.nearby.searchHint": "Search address or landmark",
  "sdk.location.nearby.empty": "No nearby places found.",
  "sdk.location.nearby.manual": "Not listed, enter manually",
  "sdk.location.nearby.retry": "Retry address",
  "sdk.location.tracking.channelName": "Field route tracking",
  "sdk.location.tracking.notifTitle": "Route tracking active",
  "sdk.location.tracking.notifBody": "Recording location points while on duty.",
  "sdk.location.tracking.stop": "Stop",
  // Camera module chrome strings
  "sdk.camera.permission.title": "Camera permission required",
  "sdk.camera.permission.body":
    "Allow camera access to capture photos, documents, or scan codes.",
  "sdk.camera.permission.permanentBody":
    "Camera permission was permanently denied. Enable it in app settings and return here.",
  "sdk.camera.capture": "Capture",
  "sdk.camera.takePhoto": "Take photo",
  "sdk.camera.retake": "Retake",
  "sdk.camera.usePhoto": "Use photo",
  "sdk.camera.rotate": "Rotate",
  "sdk.camera.sampleImage": "Sample image",
  "sdk.camera.gallery": "Gallery",
  "sdk.camera.flash": "Flash",
  "sdk.camera.flashOn": "On",
  "sdk.camera.flashOff": "Off",
  "sdk.camera.flip": "Switch camera",
  "sdk.camera.switchCamera": "Switch camera",
  "sdk.camera.preview": "Camera preview",
  "sdk.camera.capturedPreview": "Captured photo preview",
  "sdk.camera.error.noCamera": "No camera available on this device.",
  "sdk.camera.error.inUse": "Camera is unavailable or in use by another app. Try again.",
  "sdk.camera.selfie.noFace": "Position your face inside the oval",
  "sdk.camera.selfie.multipleFaces": "Only one face should be visible",
  "sdk.camera.selfie.moveCloser": "Move closer",
  "sdk.camera.selfie.moveBack": "Move back slightly",
  "sdk.camera.selfie.lookStraight": "Look straight at the camera",
  "sdk.camera.selfie.openEyes": "Keep both eyes open",
  "sdk.camera.selfie.tooDark": "Move to a brighter area",
  "sdk.camera.selfie.tooBlurry": "Hold still, image is blurry",
  "sdk.camera.selfie.holdStill": "Hold still...",
  "sdk.camera.liveness.blink": "Blink your eyes",
  "sdk.camera.liveness.smile": "Smile",
  "sdk.camera.liveness.turnLeft": "Turn your head left",
  "sdk.camera.liveness.turnRight": "Turn your head right",
  "sdk.camera.liveness.lookStraight": "Look straight for final photo",
  "sdk.camera.scan.hint": "Align QR or barcode inside the box",
  "sdk.camera.ocr.hint": "Align document text inside the frame",
  "sdk.camera.ocr.confirmLabel": "Extracted text",
  // Forms module chrome & validation fallback strings
  "sdk.forms.draft.title": "Resume saved draft?",
  "sdk.forms.draft.body":
    "You have an unsaved draft for this journey. Would you like to continue where you left off?",
  "sdk.forms.draft.resume": "Resume",
  "sdk.forms.draft.startFresh": "Start fresh",
  "sdk.forms.stepNumber": "Step {current}",
  "sdk.forms.stepProgress": "Step {current} of {total}",
  "sdk.forms.pageProgress": "Page {current} of {total}",
  "sdk.forms.submit": "Submit",
  "sdk.forms.submitting": "Submitting...",
  "sdk.forms.edit": "Edit",
  "sdk.forms.review.empty": "No details entered yet.",
  "sdk.forms.review.yes": "Yes",
  "sdk.forms.review.no": "No",
  "sdk.forms.review.location": "Location captured",
  "sdk.forms.review.locationAcc": "Location captured (±{acc} m)",
  "sdk.forms.review.photo1": "1 photo",
  "sdk.forms.review.photos": "{count} photos",
  "sdk.forms.camera.capture": "Capture",
  "sdk.forms.camera.retake": "Retake",
  "sdk.forms.camera.captured": "Captured ({count})",
  "sdk.forms.barcode.scan": "Scan code",
  "sdk.forms.ocr.scan": "Scan document",
  "sdk.forms.location.acquire": "Get current location",
  "sdk.forms.location.acquired": "Location captured (±{accuracy} m)",
  "sdk.forms.location.missing": "Location fix is required",
  "sdk.forms.address.useGps": "Use GPS",
  "sdk.forms.address.nearby": "Nearby places",
  "sdk.forms.address.lookupPincode": "Lookup pincode",
  "sdk.forms.address.selectPostOffice": "Select post office",
  "sdk.forms.address.line": "Address line",
  "sdk.forms.address.pincode": "Pincode",
  "sdk.forms.address.city": "City",
  "sdk.forms.address.subDistrict": "Sub-district",
  "sdk.forms.address.district": "District",
  "sdk.forms.address.state": "State",
  "sdk.forms.schedule.date": "Date",
  "sdk.forms.schedule.startTime": "Start time",
  "sdk.forms.schedule.endTime": "End time",
  "sdk.forms.schedule.details": "Details",
  "sdk.forms.schedule.remarks": "Remarks",
  "sdk.forms.options.retry": "Retry loading options",
  "sdk.forms.options.empty": "No options available",
  "sdk.forms.queued.title": "Saved offline",
  "sdk.forms.queued.body":
    "Your submission has been saved and will be sent automatically when you are back online.",
  "sdk.forms.validation.fixErrors": "Please fix the highlighted errors",
  "sdk.validation.required": "This field is required",
  "sdk.schedule.dateMin": "Date cannot be earlier than allowed",
  "sdk.schedule.dateMax": "Date cannot be later than allowed",
  "sdk.schedule.timePast": "Time cannot be in the past",
  // Biometric module chrome strings
  "sdk.biometric.idle": "Connect your fingerprint scanner and tap Capture.",
  "sdk.biometric.checking": "Checking RD service",
  "sdk.biometric.noRdApp.status": "RD service not installed",
  "sdk.biometric.noRdApp.body": "Install a supported UIDAI RD Service app before capturing.",
  "sdk.biometric.noRdApp.install": "Install {appName}",
  "sdk.biometric.notConnected.status": "Scanner not connected",
  "sdk.biometric.notConnected.body":
    "Connect {deviceName} via USB OTG and enable OTG in device settings.",
  "sdk.biometric.notReady": "RD service not ready ({status})",
  "sdk.biometric.ready": "Ready: {deviceName}",
  "sdk.biometric.capturing": "Place finger on {deviceName}",
  "sdk.biometric.qualityTooLow": "Low quality ({qScore}/{minQuality}). Reposition and retry.",
  "sdk.biometric.captured": "Captured",
  "sdk.biometric.capturedWithScore": "Captured (Quality {qScore}/100)",
  "sdk.biometric.cancelled": "Capture cancelled",
  "sdk.biometric.action.capture": "Capture fingerprint",
  "sdk.biometric.action.captureAgain": "Capture again",
  "sdk.biometric.action.retry": "Retry capture",
};

// Reuses onboarding-sdk Hindi wording where available (rd_onboarding_strings.xml).
export const SEED_CHROME_HI: Record<string, string> = {
  "sdk.chrome.continue": "आगे बढ़ें",
  "sdk.chrome.back": "पीछे जाएँ",
  "sdk.chrome.cancel": "रद्द करें",
  "sdk.chrome.close": "बंद करें",
  "sdk.chrome.retry": "फिर कोशिश करें",
  "sdk.chrome.copy": "कॉपी करें",
  "sdk.chrome.copied": "कॉपी हो गया",
  "sdk.chrome.loading": "लोड हो रहा है...",
  "sdk.chrome.typeInEnglish": "कृपया अंग्रेज़ी में लिखें",
  "sdk.chrome.permission.allow": "आगे बढ़ें",
  "sdk.chrome.permission.openSettings": "सेटिंग्स खोलें",
  "sdk.chrome.permission.deniedTitle": "अनुमति आवश्यक है",
  "sdk.chrome.permission.deniedBody": "आगे बढ़ने के लिए कृपया आवश्यक अनुमति दें।",
  "sdk.chrome.permission.permanentlyDeniedBody":
    "अनुमति स्थायी रूप से अस्वीकार की गई है। ऐप सेटिंग्स में जाकर अनुमति दें और वापस आएं।",
  "sdk.chrome.outcome.successTitle": "पूर्ण हुआ",
  "sdk.chrome.outcome.pendingTitle": "प्रक्रिया में",
  "sdk.chrome.outcome.failedTitle": "अनुरोध विफल रहा",
  "sdk.chrome.outcome.reversedTitle": "रिवर्स किया गया",
  "sdk.chrome.show": "दिखाएँ",
  "sdk.chrome.hide": "छुपाएँ",
  "sdk.chrome.details": "विवरण",
  "sdk.chrome.recent": "हाल के",
  "sdk.chrome.clear": "साफ़ करें",
  "sdk.chrome.searchPlaceholder": "खोजें…",
  "sdk.chrome.noMatchingOptions": "कोई मिलान नहीं",
  "sdk.chrome.closeSheet": "शीट बंद करें",
  "sdk.attendance.error.mocked": "नकली लोकेशन मिली। फ़ेक-GPS ऐप बंद करें और फिर कोशिश करें।",
  "sdk.attendance.error.outsideGeofence": "आप उपस्थिति के लिए तय क्षेत्र के बाहर हैं।",
  "sdk.attendance.error.locationStale":
    "आपकी लोकेशन नहीं मिली या पुरानी है। नई लोकेशन लेकर फिर कोशिश करें।",
  "sdk.attendance.error.retakeSelfie": "सेल्फ़ी की जाँच नहीं हो सकी। कृपया दोबारा सेल्फ़ी लें।",
  "sdk.attendance.freshLocation": "नई लोकेशन लें",
  "sdk.attendance.retakeSelfie": "सेल्फ़ी दोबारा लें",
  "sdk.attendance.recorded": "आपकी उपस्थिति दर्ज हो गई है।",
  "sdk.attendance.alreadyRecorded": "उपस्थिति पहले ही दर्ज है।",
  "sdk.attendance.atTime": "{time} पर",
  "sdk.attendance.doneTitle": "उपस्थिति पहले ही दर्ज है",
  "sdk.attendance.doneToday": "आज आप चेक-इन और चेक-आउट कर चुके हैं।",
  "sdk.attendance.checkInTime": "चेक-इन",
  "sdk.attendance.checkOutTime": "चेक-आउट",
  "sdk.attendance.done": "हो गया",
  // Location module chrome strings
  "sdk.location.disclosure.title": "स्थान अनुमति आवश्यक है",
  "sdk.location.disclosure.body":
    "यह ऐप उपयोग के दौरान आपका सटीक स्थान निम्नलिखित के लिए एकत्र करता है: {features}। सत्यापन और ऑडिट के लिए आपके निर्देशांक अनुरोधों के साथ भेजे जाते हैं। जब तक आप स्पष्ट रूप से डे ट्रैकिंग शुरू नहीं करते, बैकग्राउंड स्थान कभी एकत्र नहीं किया जाता।",
  "sdk.location.disclosure.allow": "आगे बढ़ें",
  "sdk.location.disclosure.dismiss": "अभी नहीं",
  "sdk.location.permission.title": "स्थान अनुमति दें",
  "sdk.location.permission.deniedBody": "स्थान अनुमति अस्वीकार की गई। आगे बढ़ने के लिए अनुमति दें।",
  "sdk.location.permission.permanentBody":
    "स्थान अनुमति स्थायी रूप से अस्वीकार की गई है। ऐप सेटिंग्स में जाकर अनुमति दें और वापस आएं।",
  "sdk.location.approximate.title": "सटीक स्थान आवश्यक है",
  "sdk.location.approximate.body":
    "अनुमानित स्थान सक्षम है, लेकिन इस चरण के लिए सटीक GPS स्थान आवश्यक है। ऐप सेटिंग्स में स्थान सटीकता अपडेट करें।",
  "sdk.location.servicesOff.title": "स्थान सेवाएं चालू करें",
  "sdk.location.servicesOff.body":
    "डिवाइस स्थान (GPS) बंद है। आगे बढ़ने के लिए स्थान सेवाएं चालू करें।",
  "sdk.location.servicesOff.action": "स्थान सेटिंग्स खोलें",
  "sdk.location.mock.title": "नकली स्थान का पता चला",
  "sdk.location.mock.body":
    "मॉक लोकेशन / GPS स्पूफिंग ऐप बंद करें और आगे बढ़ने के लिए पुनः जांचें।",
  "sdk.location.mock.recheck": "पुनः जांचें",
  "sdk.location.mock.exit": "बाहर निकलें",
  "sdk.location.acquiring": "स्थान प्राप्त किया जा रहा है...",
  "sdk.location.unavailable.title": "स्थान अनुपलब्ध",
  "sdk.location.unavailable.body":
    "समय पर स्थान प्राप्त नहीं हो सका। GPS सिग्नल जांचें और पुनः प्रयास करें।",
  "sdk.location.nearby.title": "पास का स्थान चुनें",
  "sdk.location.nearby.searchHint": "पता या लैंडमार्क खोजें",
  "sdk.location.nearby.empty": "पास में कोई स्थान नहीं मिला।",
  "sdk.location.nearby.manual": "सूची में नहीं है, मैन्युअल दर्ज करें",
  "sdk.location.nearby.retry": "पता पुनः प्रयास करें",
  "sdk.location.tracking.channelName": "फ़ील्ड रूट ट्रैकिंग",
  "sdk.location.tracking.notifTitle": "रूट ट्रैकिंग सक्रिय है",
  "sdk.location.tracking.notifBody": "ड्यूटी के दौरान स्थान बिंदु रिकॉर्ड किए जा रहे हैं।",
  "sdk.location.tracking.stop": "रोकें",
  // Camera module chrome strings
  "sdk.camera.permission.title": "कैमरा अनुमति आवश्यक है",
  "sdk.camera.permission.body":
    "फ़ोटो, दस्तावेज़ कैप्चर करने या कोड स्कैन करने के लिए कैमरा अनुमति दें।",
  "sdk.camera.permission.permanentBody":
    "कैमरा अनुमति स्थायी रूप से अस्वीकार की गई है। ऐप सेटिंग्स में जाकर अनुमति दें और वापस आएं।",
  "sdk.camera.capture": "कैप्चर करें",
  "sdk.camera.takePhoto": "फ़ोटो लें",
  "sdk.camera.retake": "पुनः लें",
  "sdk.camera.usePhoto": "फ़ोटो उपयोग करें",
  "sdk.camera.rotate": "घुमाएं",
  "sdk.camera.sampleImage": "नमूना छवि",
  "sdk.camera.gallery": "गैलरी",
  "sdk.camera.flash": "फ़्लैश",
  "sdk.camera.flashOn": "चालू",
  "sdk.camera.flashOff": "बंद",
  "sdk.camera.flip": "कैमरा बदलें",
  "sdk.camera.switchCamera": "कैमरा बदलें",
  "sdk.camera.preview": "कैमरा पूर्वावलोकन",
  "sdk.camera.capturedPreview": "कैप्चर की गई फ़ोटो का पूर्वावलोकन",
  "sdk.camera.error.noCamera": "इस डिवाइस पर कोई कैमरा उपलब्ध नहीं है।",
  "sdk.camera.error.inUse":
    "कैमरा अनुपलब्ध है या किसी अन्य ऐप द्वारा उपयोग में है। पुनः प्रयास करें।",
  "sdk.camera.selfie.noFace": "अपना चेहरा ओवल के अंदर रखें",
  "sdk.camera.selfie.multipleFaces": "केवल एक चेहरा दिखाई देना चाहिए",
  "sdk.camera.selfie.moveCloser": "थोड़ा पास आएं",
  "sdk.camera.selfie.moveBack": "थोड़ा पीछे हटें",
  "sdk.camera.selfie.lookStraight": "कैमरे की ओर सीधे देखें",
  "sdk.camera.selfie.openEyes": "दोनों आंखें खुली रखें",
  "sdk.camera.selfie.tooDark": "रोशनी वाली जगह पर जाएं",
  "sdk.camera.selfie.tooBlurry": "स्थिर रहें, छवि धुंधली है",
  "sdk.camera.selfie.holdStill": "स्थिर रहें...",
  "sdk.camera.liveness.blink": "अपनी आंखें झपकाएं",
  "sdk.camera.liveness.smile": "मुस्कुराएं",
  "sdk.camera.liveness.turnLeft": "अपना सिर बाईं ओर मोड़ें",
  "sdk.camera.liveness.turnRight": "अपना सिर दाईं ओर मोड़ें",
  "sdk.camera.liveness.lookStraight": "अंतिम फ़ोटो के लिए सीधे देखें",
  "sdk.camera.scan.hint": "QR या बारकोड को बॉक्स के अंदर रखें",
  "sdk.camera.ocr.hint": "दस्तावेज़ का टेक्स्ट फ़्रेम के अंदर रखें",
  "sdk.camera.ocr.confirmLabel": "निकाला गया टेक्स्ट",
  // Forms module chrome & validation fallback strings
  "sdk.forms.draft.title": "सहेजा गया ड्राफ़्ट फिर से शुरू करें?",
  "sdk.forms.draft.body":
    "इस यात्रा के लिए आपका एक अधूरा ड्राफ़्ट सहेजा हुआ है। क्या आप जहाँ छोड़ा था वहाँ से जारी रखना चाहेंगे?",
  "sdk.forms.draft.resume": "जारी रखें",
  "sdk.forms.draft.startFresh": "नए सिरे से शुरू करें",
  "sdk.forms.stepNumber": "चरण {current}",
  "sdk.forms.stepProgress": "चरण {current} / {total}",
  "sdk.forms.pageProgress": "पृष्ठ {current} / {total}",
  "sdk.forms.submit": "सबमिट करें",
  "sdk.forms.submitting": "सबमिट हो रहा है...",
  "sdk.forms.edit": "संपादित करें",
  "sdk.forms.review.empty": "अभी तक कोई विवरण दर्ज नहीं किया गया है।",
  "sdk.forms.review.yes": "हाँ",
  "sdk.forms.review.no": "नहीं",
  "sdk.forms.review.location": "स्थान कैप्चर किया गया",
  "sdk.forms.review.locationAcc": "स्थान कैप्चर किया गया (±{acc} m)",
  "sdk.forms.review.photo1": "1 फ़ोटो",
  "sdk.forms.review.photos": "{count} फ़ोटो",
  "sdk.forms.camera.capture": "कैप्चर करें",
  "sdk.forms.camera.retake": "पुनः लें",
  "sdk.forms.camera.captured": "कैप्चर की गईं ({count})",
  "sdk.forms.barcode.scan": "कोड स्कैन करें",
  "sdk.forms.ocr.scan": "दस्तावेज़ स्कैन करें",
  "sdk.forms.location.acquire": "वर्तमान स्थान प्राप्त करें",
  "sdk.forms.location.acquired": "स्थान कैप्चर किया गया (±{accuracy} m)",
  "sdk.forms.location.missing": "स्थान आवश्यक है",
  "sdk.forms.address.useGps": "GPS का उपयोग करें",
  "sdk.forms.address.nearby": "पास के स्थान",
  "sdk.forms.address.lookupPincode": "पिनकोड खोजें",
  "sdk.forms.address.selectPostOffice": "डाकघर चुनें",
  "sdk.forms.address.line": "पता",
  "sdk.forms.address.pincode": "पिनकोड",
  "sdk.forms.address.city": "शहर",
  "sdk.forms.address.subDistrict": "उप-ज़िला / तहसील",
  "sdk.forms.address.district": "ज़िला",
  "sdk.forms.address.state": "राज्य",
  "sdk.forms.schedule.date": "दिनांक",
  "sdk.forms.schedule.startTime": "शुरू होने का समय",
  "sdk.forms.schedule.endTime": "समाप्त होने का समय",
  "sdk.forms.schedule.details": "विवरण",
  "sdk.forms.schedule.remarks": "टिप्पणी",
  "sdk.forms.options.retry": "विकल्प फिर से लोड करें",
  "sdk.forms.options.empty": "कोई विकल्प उपलब्ध नहीं है",
  "sdk.forms.queued.title": "ऑफ़लाइन सहेजा गया",
  "sdk.forms.queued.body":
    "आपका सबमिशन सहेज लिया गया है और ऑनलाइन आने पर अपने आप भेज दिया जाएगा।",
  "sdk.forms.validation.fixErrors": "कृपया चिह्नित त्रुटियों को ठीक करें",
  "sdk.validation.required": "यह फ़ील्ड आवश्यक है",
  "sdk.schedule.dateMin": "दिनांक अनुमति से पहले का नहीं हो सकता",
  "sdk.schedule.dateMax": "दिनांक अनुमति के बाद का नहीं हो सकता",
  "sdk.schedule.timePast": "समय बीते हुए समय का नहीं हो सकता",
  // Biometric module chrome strings
  "sdk.biometric.idle": "अपना फ़िंगरप्रिंट स्कैनर कनेक्ट करें और कैप्चर पर टैप करें।",
  "sdk.biometric.checking": "RD सेवा जाँची जा रही है",
  "sdk.biometric.noRdApp.status": "RD सेवा इंस्टॉल नहीं है",
  "sdk.biometric.noRdApp.body": "कैप्चर करने से पहले समर्थित UIDAI RD सेवा ऐप इंस्टॉल करें।",
  "sdk.biometric.noRdApp.install": "{appName} इंस्टॉल करें",
  "sdk.biometric.notConnected.status": "स्कैनर कनेक्ट नहीं है",
  "sdk.biometric.notConnected.body":
    "USB OTG के माध्यम से {deviceName} कनेक्ट करें और डिवाइस सेटिंग्स में OTG चालू करें।",
  "sdk.biometric.notReady": "RD सेवा तैयार नहीं है ({status})",
  "sdk.biometric.ready": "तैयार: {deviceName}",
  "sdk.biometric.capturing": "{deviceName} पर उंगली रखें",
  "sdk.biometric.qualityTooLow":
    "कम गुणवत्ता ({qScore}/{minQuality})। उंगली ठीक से रखकर पुनः प्रयास करें।",
  "sdk.biometric.captured": "कैप्चर किया गया",
  "sdk.biometric.capturedWithScore": "कैप्चर किया गया (गुणवत्ता {qScore}/100)",
  "sdk.biometric.cancelled": "कैप्चर रद्द किया गया",
  "sdk.biometric.action.capture": "फ़िंगरप्रिंट कैप्चर करें",
  "sdk.biometric.action.captureAgain": "फिर से कैप्चर करें",
  "sdk.biometric.action.retry": "पुनः कैप्चर करें",
};

function sdkCodeToMessageKey(code: string): string {
  const withoutPrefix = code.replace(/^SDK_/, "");
  const parts = withoutPrefix.toLowerCase().split("_").filter(Boolean);
  const camel = parts
    .map((part, idx) => (idx === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join("");
  return `sdk.messages.${camel}`;
}

function buildSdkMessagesSeed(): { en: Record<string, string>; hi: Record<string, string> } {
  const en: Record<string, string> = {};
  const hi: Record<string, string> = {};

  for (const [code, entry] of Object.entries(catalogueMessages)) {
    if (!code.startsWith("SDK_")) continue;
    const key = sdkCodeToMessageKey(code);
    en[key] = entry.en;
    hi[key] = entry.hi;
  }
  return { en, hi };
}

function collectTextRefs(node: unknown, out: Record<string, string>): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectTextRefs(item, out);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (typeof obj.key === "string" && typeof obj.en === "string" && Object.keys(obj).length === 2) {
    out[obj.key] = obj.en;
    return;
  }
  for (const value of Object.values(obj)) {
    collectTextRefs(value, out);
  }
}

function buildSdkJourneysEnSeed(
  samplesDir = fileURLToPath(
    new URL("../../../../../contracts/sdk-config/samples/", import.meta.url),
  ),
): Record<string, string> {
  const files = readdirSync(samplesDir)
    .filter((f) => f.endsWith(".json"))
    .sort();
  const out: Record<string, string> = {};
  for (const file of files) {
    const raw = JSON.parse(readFileSync(join(samplesDir, file), "utf8")) as unknown;
    collectTextRefs(raw, out);
  }
  return Object.fromEntries(
    Object.keys(out)
      .sort()
      .map((k) => [k, out[k]!]),
  );
}

function buildSdkJourneysHiSeed(
  file = fileURLToPath(
    new URL("../../../../../contracts/sdk-config/i18n/sdk.journeys.hi.json", import.meta.url),
  ),
): Record<string, string> {
  return JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
}

export function buildAllSeedPacks() {
  const messages = buildSdkMessagesSeed();
  const journeysEn = buildSdkJourneysEnSeed();
  const journeysHi = buildSdkJourneysHiSeed();
  return [
    { namespace: "sdk.chrome", locale: "en", body: SEED_CHROME_EN },
    { namespace: "sdk.chrome", locale: "hi", body: SEED_CHROME_HI },
    { namespace: "sdk.messages", locale: "en", body: messages.en },
    { namespace: "sdk.messages", locale: "hi", body: messages.hi },
    { namespace: "sdk.journeys", locale: "en", body: journeysEn },
    { namespace: "sdk.journeys", locale: "hi", body: journeysHi },
    { namespace: "portal", locale: "en", body: PORTAL_SEED_EN },
    { namespace: "portal", locale: "hi", body: PORTAL_SEED_HI },
    { namespace: "admin", locale: "en", body: ADMIN_SEED_EN },
    { namespace: "admin", locale: "hi", body: ADMIN_SEED_HI },
    { namespace: "kyc", locale: "en", body: KYC_SEED_EN },
    { namespace: "kyc", locale: "hi", body: KYC_SEED_HI },
  ];
}

function canonicalChecksum(body: Record<string, string>): string {
  const sorted = Object.fromEntries(
    Object.keys(body)
      .sort()
      .map((k) => [k, body[k]!]),
  );
  return sha256Hex(JSON.stringify(sorted));
}

async function runI18nSeed() {
  const config = loadConfig(process.env);
  if (config.DEPLOY_ENV === "production") {
    throw new Error("Refusing to run i18n seed in production (DEPLOY_ENV=production).");
  }
  const database = createDatabase(config);
  const db = database.db;

  try {
    for (const loc of SEED_LOCALES) {
      await db.insert(i18nLocales).values(loc).onConflictDoNothing({ target: i18nLocales.tag });
    }

    for (const pack of buildAllSeedPacks()) {
      const [existing] = await db
        .select({ id: i18nPacks.id })
        .from(i18nPacks)
        .where(
          and(
            eq(i18nPacks.namespace, pack.namespace),
            eq(i18nPacks.locale, pack.locale),
            eq(i18nPacks.status, "published"),
          ),
        )
        .limit(1);

      if (!existing) {
        await db.insert(i18nPacks).values({
          namespace: pack.namespace,
          locale: pack.locale,
          version: 1,
          status: "published",
          body: pack.body,
          checksum: canonicalChecksum(pack.body),
          createdBy: "dev:seed",
          publishedAt: new Date(),
          publishedBy: "dev:seed",
        });
        console.log(
          `Seeded published i18n pack: ${pack.namespace} (${pack.locale}, ${Object.keys(pack.body).length} keys)`,
        );
      }
    }
  } finally {
    await database.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runI18nSeed();
}
