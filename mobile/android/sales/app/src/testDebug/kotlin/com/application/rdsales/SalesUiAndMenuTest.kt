package com.application.rdsales

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import dev.rd.kit.location.KitLocationGate
import dev.rd.kit.location.LocationGateStatus
import dev.rd.kit.ui.theme.KitTheme
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class SalesUiAndMenuTest {
    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun menuMapperIgnoresUnknownIdsAndShowsOnlyRegisteredOnes() {
        val registered = listOf(
            SalesMenuDestination(
                id = "sales.attendance",
                titleEn = "Attendance",
                titleHi = "उपस्थिति",
                icon = Icons.Filled.CheckCircle,
                testTag = "sales-menu-attendance",
            ),
        )
        val mapped = SalesMenuMapper.map(
            permissions = listOf("sales.unknown", "sales.leads.future", "sales.attendance", "sales.attendance"),
            registeredDestinations = registered,
        )
        assertEquals(listOf("sales.attendance"), mapped.map { it.id })
        assertTrue(SalesMenuMapper.map(listOf("sales.attendance"), emptyList()).isEmpty())
    }

    @Test
    fun emptyMenuShowsPlainExplanationAndProfileShowsOnlyServerFields() {
        val profile = SalesProfile(
            employeeId = "emp-1",
            employeeCode = "EMP001",
            name = "Asha Verma",
            levelLabel = "Field Officer",
            managerName = null,
            maskedMobile = "******4321",
        )
        val strings = SalesStrings.forLang("en")
        composeRule.setContent {
            KitTheme {
                SalesHomeShell(
                    state = SalesHomeUiState.Ready(profile, emptyList()),
                    language = "en",
                    strings = strings,
                    onRetryLoad = {},
                    onSelectLanguage = {},
                    onSignOut = {},
                )
            }
        }

        composeRule.onNodeWithTag("sales-home-empty").assertIsDisplayed()
        composeRule.onNodeWithText(strings.homeEmptyTitle).assertIsDisplayed()

        composeRule.onNodeWithTag("sales-tab-profile").performClick()
        composeRule.onNodeWithTag("sales-profile-root").assertIsDisplayed()
        composeRule.onNodeWithText("Asha Verma").assertIsDisplayed()
        composeRule.onNodeWithText("EMP001").assertIsDisplayed()
        composeRule.onNodeWithText("Field Officer").assertIsDisplayed()
        composeRule.onNodeWithText(strings.profileManagerLabel).assertDoesNotExist()
        composeRule.onNodeWithTag("sales-signout-button").assertHeightIsAtLeast(48.dp)
    }

    @Test
    fun hindiStringsAndLargeFontScaleKeepButtonsUnclippedWithA11yLabels() {
        val strings = SalesStrings.forLang("hi")
        composeRule.setContent {
            CompositionLocalProvider(LocalDensity provides Density(density = 2f, fontScale = 2f)) {
                KitTheme {
                    SalesSignInScreen(
                        state = SalesSignInUiState(
                            step = SalesSignInStep.SIGN_IN,
                            captchaId = "cap-1",
                            captchaImage = "2 + 3 = ?",
                            sessionNotice = strings.sessionReplacedMessage,
                        ),
                        strings = strings,
                        developerPanel = null,
                        onRefreshCaptcha = {},
                        onSubmitLogin = { _, _ -> },
                        onSubmitOtp = {},
                        onResendOtp = {},
                        onChangeNumber = {},
                        onDismissSessionNotice = {},
                        onDismissOutcomeError = {},
                    )
                }
            }
        }

        composeRule.onNodeWithTag("sales-signin-session-notice").assertIsDisplayed()
        composeRule.onNodeWithTag("sales-signin-captcha-refresh").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-signin-captcha-refresh").assertHeightIsAtLeast(48.dp)
        composeRule.onNodeWithContentDescription(strings.captchaRefreshDesc).assertIsDisplayed()
        composeRule.onNodeWithTag("sales-signin-submit").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-signin-submit").assertHeightIsAtLeast(48.dp)
        composeRule.onNodeWithText(strings.sendOtpButton).assertIsDisplayed()
    }

    @Test
    fun locationGateShowsClearScreensForPermissionGpsAndUnavailableInEnAndHi() {
        val current = androidx.compose.runtime.mutableStateOf("en" to LocationGateStatus.PERMISSION_REQUIRED)
        composeRule.setContent {
            val (lang, status) = current.value
            val strings = SalesStrings.forLang(lang)
            KitTheme {
                dev.rd.kit.location.LocationGateBlockingContent(
                    status = status,
                    strings = strings.locationStrings,
                    onRetry = {},
                    onOpenSettings = {},
                )
            }
        }
        for (lang in listOf("en", "hi")) {
            val strings = SalesStrings.forLang(lang)
            for (status in listOf(
                LocationGateStatus.PERMISSION_REQUIRED,
                LocationGateStatus.GPS_DISABLED,
                LocationGateStatus.FIX_UNAVAILABLE,
            )) {
                current.value = lang to status
                val expectedTitle = when (status) {
                    LocationGateStatus.PERMISSION_REQUIRED -> strings.locationStrings.permissionTitle
                    LocationGateStatus.GPS_DISABLED -> strings.locationStrings.gpsTitle
                    LocationGateStatus.FIX_UNAVAILABLE -> strings.locationStrings.unavailableTitle
                    else -> ""
                }
                composeRule.onNodeWithTag("location-gate").assertIsDisplayed()
                composeRule.onNodeWithText(expectedTitle).assertIsDisplayed()
                composeRule.onNodeWithTag("location-gate-retry").assertHeightIsAtLeast(48.dp)
                composeRule.onNodeWithTag("location-gate-settings").assertHeightIsAtLeast(48.dp)
            }
        }
    }

    @Test
    fun homeShellShowsRefreshErrorBannerWhileKeepingLoadedProfile() {
        val profile = SalesProfile(
            employeeId = "emp-1",
            employeeCode = "EMP001",
            name = "Asha Verma",
            levelLabel = "Field Officer",
        )
        val strings = SalesStrings.forLang("en")
        composeRule.setContent {
            KitTheme {
                SalesHomeShell(
                    state = SalesHomeUiState.Ready(
                        profile = profile,
                        menu = emptyList(),
                        refreshError = strings.noNetworkMessage,
                    ),
                    language = "en",
                    strings = strings,
                    onRetryLoad = {},
                    onSelectLanguage = {},
                    onSignOut = {},
                )
            }
        }
        composeRule.onNodeWithTag("sales-home-refresh-error").assertIsDisplayed()
        composeRule.onNodeWithTag("sales-home-empty").assertIsDisplayed()
    }

    @Test
    fun fakeFieldTransportRefusesCallsWithoutLocationExceptCaptcha() = runTest {
        var fix: dev.rd.kit.core.http.GeoFix? = null
        var gateReopened = false
        val transport = FakeFieldTransport(
            geoProvider = { fix },
            onLocationRequired = { gateReopened = true },
        )
        assertEquals(200, transport.get("/field/auth/v1/captcha", false).status)
        assertFalse(gateReopened)

        val noLoc = transport.postJson("/field/auth/v1/login", "{}")
        assertEquals(428, noLoc.status)
        assertTrue(gateReopened)

        fix = dev.rd.kit.core.http.GeoFix(28.6, 77.2, 10, 1000L, "precise", mock = true)
        assertEquals(422, transport.get("/field/me/v1/", true).status)

        fix = dev.rd.kit.core.http.GeoFix(28.6, 77.2, 10, 1000L, "precise", mock = false)
        assertEquals(200, transport.get("/field/me/v1/", true).status)
    }
}
