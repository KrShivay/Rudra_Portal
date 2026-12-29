package com.application.rdsales

import dev.rd.kit.core.i18n.KitStrings
import dev.rd.kit.core.i18n.MessagePack

/**
 * Hindi for the shared camera screens. The SDK bundles English only and gets other languages
 * from its own API, which this app does not call. Same texts as `bff/src/modules/sdk/i18n/seed.ts`.
 */
internal val salesCameraStringsHi = MessagePack(
    namespace = KitStrings.NAMESPACE_CHROME,
    locale = "hi",
    messages = mapOf(
        "sdk.chrome.cancel" to "रद्द करें",
        "sdk.chrome.close" to "बंद करें",
        "sdk.chrome.retry" to "फिर कोशिश करें",
        "sdk.chrome.permission.allow" to "आगे बढ़ें",
        "sdk.chrome.permission.openSettings" to "सेटिंग्स खोलें",
        "sdk.camera.permission.title" to "कैमरा अनुमति आवश्यक है",
        "sdk.camera.permission.body" to "फ़ोटो, दस्तावेज़ कैप्चर करने या कोड स्कैन करने के लिए कैमरा अनुमति दें।",
        "sdk.camera.permission.permanentBody" to "कैमरा अनुमति स्थायी रूप से अस्वीकार की गई है। ऐप सेटिंग्स में जाकर अनुमति दें और वापस आएं।",
        "sdk.camera.takePhoto" to "फ़ोटो लें",
        "sdk.camera.retake" to "पुनः लें",
        "sdk.camera.usePhoto" to "फ़ोटो उपयोग करें",
        "sdk.camera.rotate" to "घुमाएं",
        "sdk.camera.sampleImage" to "नमूना छवि",
        "sdk.camera.gallery" to "गैलरी",
        "sdk.camera.flash" to "फ़्लैश",
        "sdk.camera.flashOn" to "चालू",
        "sdk.camera.flashOff" to "बंद",
        "sdk.camera.switchCamera" to "कैमरा बदलें",
        "sdk.camera.preview" to "कैमरा पूर्वावलोकन",
        "sdk.camera.capturedPreview" to "कैप्चर की गई फ़ोटो का पूर्वावलोकन",
        "sdk.camera.error.noCamera" to "इस डिवाइस पर कोई कैमरा उपलब्ध नहीं है।",
        "sdk.camera.error.inUse" to "कैमरा अनुपलब्ध है या किसी अन्य ऐप द्वारा उपयोग में है। पुनः प्रयास करें।",
        "sdk.camera.selfie.noFace" to "अपना चेहरा ओवल के अंदर रखें",
        "sdk.camera.selfie.multipleFaces" to "केवल एक चेहरा दिखाई देना चाहिए",
        "sdk.camera.selfie.moveCloser" to "थोड़ा पास आएं",
        "sdk.camera.selfie.moveBack" to "थोड़ा पीछे हटें",
        "sdk.camera.selfie.lookStraight" to "कैमरे की ओर सीधे देखें",
        "sdk.camera.selfie.openEyes" to "दोनों आंखें खुली रखें",
        "sdk.camera.selfie.tooDark" to "रोशनी वाली जगह पर जाएं",
        "sdk.camera.selfie.tooBlurry" to "स्थिर रहें, छवि धुंधली है",
        "sdk.camera.selfie.holdStill" to "स्थिर रहें...",
        "sdk.camera.liveness.blink" to "अपनी आंखें झपकाएं",
        "sdk.camera.liveness.smile" to "मुस्कुराएं",
        "sdk.camera.liveness.turnLeft" to "अपना सिर बाईं ओर मोड़ें",
        "sdk.camera.liveness.turnRight" to "अपना सिर दाईं ओर मोड़ें",
        "sdk.camera.liveness.lookStraight" to "अंतिम फ़ोटो के लिए सीधे देखें",
        "sdk.camera.ocr.confirmLabel" to "निकाला गया टेक्स्ट",
    ),
)
