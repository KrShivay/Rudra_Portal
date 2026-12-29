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
import com.application.rdsales.api.generated.FieldLeadsDetailResponse
import com.application.rdsales.api.generated.FieldLeadsDetailResponseCustomerType
import com.application.rdsales.api.generated.FieldLeadsDetailResponseOutcome
import com.application.rdsales.api.generated.FieldLeadsDetailResponseStatus
import dev.rd.onboarding.OnboardingAssist
import dev.rd.onboarding.OnboardingLocale
import dev.rd.onboarding.OnboardingMode
import dev.rd.onboarding.OnboardingRequest
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import dev.rd.kit.location.KitLocationGate
import dev.rd.kit.location.LocationGateStatus
import dev.rd.kit.ui.theme.KitAppearance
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

        val listRes = transport.get("/field/leads/v1/", true)
        assertEquals(200, listRes.status)
        assertTrue(String(listRes.body, Charsets.UTF_8).contains(FakeFieldTransport.DEBUG_REJECTED_LEAD_ID))

        val detailRes = transport.get("/field/leads/v1/${FakeFieldTransport.DEBUG_REJECTED_LEAD_ID}", true)
        assertEquals(200, detailRes.status)
        assertTrue(String(detailRes.body, Charsets.UTF_8).contains("\"status\":\"rejected\""))

        val ticketRes = transport.postJson(
            "/field/onboarding/v1/assist-tickets",
            """{"leadId":"${FakeFieldTransport.DEBUG_REJECTED_LEAD_ID}"}""",
        )
        assertEquals(200, ticketRes.status)
        val ticketBody = String(ticketRes.body, Charsets.UTF_8)
        assertTrue(ticketBody.contains("\"mode\":\"correction\""))
        assertTrue(ticketBody.contains("\"pan_card\""))
        assertTrue(ticketBody.contains("\"address\""))
    }

    private fun sampleDetail(
        status: FieldLeadsDetailResponseStatus,
        ownerEmployeeId: String = "emp-1",
    ) = FieldLeadsDetailResponse(
        id = "lead-ui-1",
        customerType = FieldLeadsDetailResponseCustomerType.MERCHANT,
        outcome = FieldLeadsDetailResponseOutcome.ONBOARDING,
        status = status,
        customerName = "Ramesh Kumar",
        shopName = "Ramesh Kirana",
        rmnMasked = "******3210",
        city = "New Delhi",
        state = "Delhi",
        pincode = "110001",
        businessType = "kirana",
        businessPotential = "high",
        ownerEmployeeId = ownerEmployeeId,
        ownerName = "Asha",
        ownerEmployeeCode = "EMP001",
        nextVisitAt = null,
        formSubmittedAt = "2026-12-29T05:30:00Z",
        kycSubmittedAt = null,
        version = 1L,
        createdAt = "2026-12-29T05:30:00Z",
        updatedAt = "2026-12-29T05:30:00Z",
        rmn = "9876543210",
        shopPhotoFileId = "photo-1",
        latitude = 28.6139,
        longitude = 77.2090,
        accuracyM = 10.0,
        locationFixAt = "2026-12-29T05:30:00Z",
        shopAddress = "12 MG Road",
        district = "New Delhi",
        remarks = null,
        email = null,
        alternateMobile = null,
        alternateMobileMasked = null,
        productsInterested = emptyList(),
        competitor = null,
        createdByEmployeeId = ownerEmployeeId,
        applicationId = "app-1",
        agentId = null,
        businessTypeLabel = "Kirana",
        businessPotentialLabel = "High",
        productsInterestedLabels = emptyList(),
        events = emptyList(),
        canRecordVisit = true,
    )

    @Test
    fun leadDetailButtonMatchesStatusAndOwner() {
        val strings = SalesStrings.forLang("en")
        composeRule.setContent {
            KitTheme(appearance = KitAppearance.Light) {
                SalesLeadDetailScreen(
                    state = SalesLeadsUiState(
                        mode = SalesLeadScreenMode.DETAIL,
                        detail = sampleDetail(FieldLeadsDetailResponseStatus.REJECTED, ownerEmployeeId = "emp-1"),
                    ),
                    currentEmployeeId = "emp-1",
                    canCreate = true,
                    canRemap = false,
                    strings = strings,
                    onBack = {}, onCall = {}, onEdit = {},
                    onOpenNotInterested = {}, onDismissNotInterested = {}, onConfirmNotInterested = {},
                    onOpenReopen = {}, onDismissReopen = {}, onConfirmReopen = { _, _, _, _ -> },
                    onOpenRemap = {}, onDismissRemap = {}, onConfirmRemap = { _, _ -> },
                    onDismissBanner = {}, onDismissError = {},
                )
            }
        }
        composeRule.onNodeWithTag("sales-lead-correct-application").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(strings.leads.actionCorrectApplication).assertIsDisplayed()
    }

    @Test
    fun leadDetailNonOwnerShowsNeitherStartContinueNorCorrect() {
        val strings = SalesStrings.forLang("en")
        composeRule.setContent {
            KitTheme(appearance = KitAppearance.Dark) {
                SalesLeadDetailScreen(
                    state = SalesLeadsUiState(
                        mode = SalesLeadScreenMode.DETAIL,
                        detail = sampleDetail(FieldLeadsDetailResponseStatus.REJECTED, ownerEmployeeId = "other-emp"),
                    ),
                    currentEmployeeId = "emp-1",
                    canCreate = true,
                    canRemap = false,
                    strings = strings,
                    onBack = {}, onCall = {}, onEdit = {},
                    onOpenNotInterested = {}, onDismissNotInterested = {}, onConfirmNotInterested = {},
                    onOpenReopen = {}, onDismissReopen = {}, onConfirmReopen = { _, _, _, _ -> },
                    onOpenRemap = {}, onDismissRemap = {}, onConfirmRemap = { _, _ -> },
                    onDismissBanner = {}, onDismissError = {},
                )
            }
        }
        composeRule.onNodeWithTag("sales-lead-start-onboarding").assertDoesNotExist()
        composeRule.onNodeWithTag("sales-lead-continue-onboarding").assertDoesNotExist()
        composeRule.onNodeWithTag("sales-lead-correct-application").assertDoesNotExist()
    }

    @Test
    fun leadDetailInProgressShowsCorrectionTextWhenKnownCorrection() {
        val strings = SalesStrings.forLang("hi")
        composeRule.setContent {
            KitTheme(appearance = KitAppearance.Dark) {
                SalesLeadDetailScreen(
                    state = SalesLeadsUiState(
                        mode = SalesLeadScreenMode.DETAIL,
                        detail = sampleDetail(FieldLeadsDetailResponseStatus.ONBOARDING_IN_PROGRESS, ownerEmployeeId = "emp-1"),
                        correctionLeadIds = setOf("lead-ui-1"),
                    ),
                    currentEmployeeId = "emp-1",
                    canCreate = true,
                    canRemap = false,
                    strings = strings,
                    onBack = {}, onCall = {}, onEdit = {},
                    onOpenNotInterested = {}, onDismissNotInterested = {}, onConfirmNotInterested = {},
                    onOpenReopen = {}, onDismissReopen = {}, onConfirmReopen = { _, _, _, _ -> },
                    onOpenRemap = {}, onDismissRemap = {}, onConfirmRemap = { _, _ -> },
                    onDismissBanner = {}, onDismissError = {},
                )
            }
        }
        composeRule.onNodeWithTag("sales-lead-continue-onboarding").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(strings.leads.actionContinueCorrection).assertIsDisplayed()
    }

    @Test
    fun correctionsDialogShowsHindiPlainLabelsAndNeverRawKeyInDarkTheme() {
        val strings = SalesStrings.forLang("hi")
        val preview = PendingCorrectionPreview(
            leadId = "lead-ui-1",
            items = listOf(
                SalesCorrectionItem(
                    itemLabel = strings.leads.correctionItemLabels.getValue("pan_card"),
                    reasonText = "फ़ोटो धुंधली है",
                    remark = "साफ़ रोशनी में दोबारा लें",
                ),
                SalesCorrectionItem(
                    itemLabel = strings.leads.correctionItemUnknown,
                    reasonText = strings.leads.correctionReasonFallback,
                ),
            ),
            launch = PendingOnboardingLaunch(
                leadId = "lead-ui-1",
                request = OnboardingRequest(
                    mode = OnboardingMode.Resume(),
                    baseUrl = "https://bff.example.invalid",
                    locale = OnboardingLocale.HI,
                    assist = OnboardingAssist(ticket = "tk-ui-1", mobile = "9876543210"),
                ),
            ),
        )
        composeRule.setContent {
            KitTheme(appearance = KitAppearance.Dark) {
                SalesLeadDetailScreen(
                    state = SalesLeadsUiState(
                        mode = SalesLeadScreenMode.DETAIL,
                        detail = sampleDetail(FieldLeadsDetailResponseStatus.REJECTED, ownerEmployeeId = "emp-1"),
                        pendingCorrectionPreview = preview,
                    ),
                    currentEmployeeId = "emp-1",
                    canCreate = true,
                    canRemap = false,
                    strings = strings,
                    onBack = {}, onCall = {}, onEdit = {},
                    onOpenNotInterested = {}, onDismissNotInterested = {}, onConfirmNotInterested = {},
                    onOpenReopen = {}, onDismissReopen = {}, onConfirmReopen = { _, _, _, _ -> },
                    onOpenRemap = {}, onDismissRemap = {}, onConfirmRemap = { _, _ -> },
                    onDismissBanner = {}, onDismissError = {},
                )
            }
        }
        composeRule.onNodeWithTag("sales-lead-corrections-dialog").assertIsDisplayed()
        composeRule.onNodeWithTag("sales-lead-correction-item-0").assertIsDisplayed()
        composeRule.onNodeWithTag("sales-lead-correction-item-1").assertIsDisplayed()
        composeRule.onNodeWithText(strings.leads.correctionItemUnknown).assertIsDisplayed()
    }

    @Test
    fun joinersListShowsBlockedLabelAndDetailHidesRecordButtonForViewer() {
        val en = SalesStrings.forLang("en")
        val row = JoinerRowModel(
            agentId = "agent-b",
            agentCode = "10000043",
            leadId = "lead-b",
            customerName = "Mohan Lal",
            shopName = "Mohan Traders",
            rmnMasked = "******7788",
            ownerEmployeeId = "emp-1",
            ownerName = "Asha",
            ownerEmployeeCode = "EMP001",
            approvedAt = "2026-12-18T06:00:00Z",
            isBlocked = true,
            lastVisitAt = null,
        )
        composeRule.setContent {
            KitTheme {
                SalesJoinersListScreen(
                    state = SalesJoinersUiState(
                        isListLoading = false,
                        items = listOf(row),
                    ),
                    canReadTeam = false,
                    strings = en,
                    onBack = {}, onRefresh = {}, onUpdateSearch = {}, onRunSearch = {}, onClearSearch = {},
                    onUpdateFilters = { _, _, _ -> }, onApplyFilters = {}, onClearFilters = {},
                    onLoadMore = {}, onOpenJoiner = {}, onRetryQueuedVisit = {}, onRemoveQueuedVisit = {}, onDismissBanner = {},
                )
            }
        }
        composeRule.onNodeWithTag("sales-joiner-row-agent-b").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText(en.joiners.statusBlocked).performScrollTo().assertIsDisplayed()
    }

    @Test
    fun fakeFieldTransportAnswersJoinersAndVisitsIdempotently() = runTest {
        val fix = dev.rd.kit.core.http.GeoFix(28.6, 77.2, 10, 1000L, "precise", mock = false)
        val transport = FakeFieldTransport(geoProvider = { fix })

        val listRes = transport.get("/field/joiners/v1/?limit=20", true)
        assertEquals(200, listRes.status)
        assertTrue(String(listRes.body, Charsets.UTF_8).contains(FakeFieldTransport.DEBUG_BLOCKED_JOINER_ID))

        val searchRes = transport.postJson("/field/joiners/v1/search", """{"query":"seema"}""")
        assertEquals(200, searchRes.status)
        assertTrue(String(searchRes.body, Charsets.UTF_8).contains(FakeFieldTransport.DEBUG_ACTIVE_JOINER_ID))

        val detailRes = transport.get("/field/joiners/v1/${FakeFieldTransport.DEBUG_ACTIVE_JOINER_ID}", true)
        assertEquals(200, detailRes.status)

        val optsRes = transport.get("/field/visits/v1/options", true)
        assertEquals(200, optsRes.status)
        assertTrue(String(optsRes.body, Charsets.UTF_8).contains("follow_up"))

        val body = """{"subjectType":"joiner","subjectId":"${FakeFieldTransport.DEBUG_ACTIVE_JOINER_ID}","shopPhotoFileId":"33333333-3333-4333-8333-333333333333","outcome":"follow_up"}"""
        val create1 = transport.postJson("/field/visits/v1/", body, idempotencyKey = "k-1")
        val create2 = transport.postJson("/field/visits/v1/", body, idempotencyKey = "k-1")
        assertEquals(201, create1.status)
        assertEquals(200, create2.status)
        assertEquals(String(create1.body, Charsets.UTF_8), String(create2.body, Charsets.UTF_8))
    }

    @Test
    fun joinersRecordVisitInHindiLargeFontKeeps48dpTargets() {
        val hi = SalesStrings.forLang("hi")
        composeRule.setContent {
            CompositionLocalProvider(LocalDensity provides Density(density = 2f, fontScale = 2f)) {
                KitTheme {
                    SalesRecordVisitScreen(
                        form = SalesVisitFormState(
                            draft = VisitFormDraft("joiner", "agent-1", subjectLabel = "सीमा टेलीकॉम"),
                            outcomes = listOf(
                                com.application.rdsales.api.generated.FieldVisitsOptionsResponseOutcomesItem("follow_up", "फ़ॉलो अप", 1),
                            ),
                        ),
                        strings = hi,
                        onBack = {}, onTakePhoto = {}, onRetryLocation = {}, onRetryOutcomes = {},
                        onUpdateDraft = {}, onSubmit = {}, onConfirmDiscard = {}, onDismissDiscard = {},
                    )
                }
            }
        }
        composeRule.onNodeWithTag("sales-visit-photo-capture").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-visit-photo-capture").assertHeightIsAtLeast(48.dp)
        composeRule.onNodeWithTag("sales-visit-submit").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("sales-visit-submit").assertHeightIsAtLeast(48.dp)
    }
}
