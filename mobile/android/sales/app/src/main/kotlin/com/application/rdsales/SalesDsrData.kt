package com.application.rdsales

import com.application.rdsales.api.generated.FieldDsrActivitiesResponse
import com.application.rdsales.api.generated.FieldDsrDetailResponse
import com.application.rdsales.api.generated.FieldDsrDetailResponseDaysItemTotals
import com.application.rdsales.api.generated.FieldDsrDetailResponseStatus
import com.application.rdsales.api.generated.FieldDsrDetailResponseTotals
import com.application.rdsales.api.generated.FieldDsrListResponse
import com.application.rdsales.api.generated.FieldDsrListResponseItemsItemStatus
import com.application.rdsales.api.generated.FieldDsrListResponseItemsItemTotals
import com.application.rdsales.api.generated.FieldRoutes
import dev.rd.session.SessionTransport
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/** An inclusive range of IST days. */
data class DsrRange(val from: LocalDate, val to: LocalDate) {
    val isOneDay: Boolean get() = from == to

    companion object {
        const val MAX_DAYS = 31L

        /** Null when the server would refuse the dates. */
        fun parse(from: String, to: String, today: LocalDate): DsrRange? {
            val start = runCatching { LocalDate.parse(from.trim()) }.getOrNull() ?: return null
            val end = runCatching { LocalDate.parse(to.trim()) }.getOrNull() ?: return null
            val fits = start <= end && end <= today && ChronoUnit.DAYS.between(start, end) < MAX_DAYS
            return if (fits) DsrRange(start, end) else null
        }
    }
}

enum class DsrPreset {
    TODAY, YESTERDAY, LAST_7_DAYS, THIS_MONTH, CUSTOM;

    /** Null for [CUSTOM], which has its own dates. */
    fun range(today: LocalDate): DsrRange? = when (this) {
        TODAY -> DsrRange(today, today)
        YESTERDAY -> DsrRange(today.minusDays(1), today.minusDays(1))
        LAST_7_DAYS -> DsrRange(today.minusDays(6), today)
        THIS_MONTH -> DsrRange(today.withDayOfMonth(1), today)
        CUSTOM -> null
    }
}

/** The same counts for a person, a range or one day. */
data class DsrTotals(
    val daysPresent: Long,
    val firstInAt: String?,
    val lastOutAt: String?,
    val leadsCreated: Long,
    val leadsMovedToOnboarding: Long,
    val kycSubmitted: Long,
    val approved: Long,
    val rejected: Long,
    val leadVisits: Long,
    val agentVisits: Long,
    val overdueCalls: Long,
    val overdueVisits: Long,
    /** What customers said they paid. Not money received. */
    val reportedPaymentCount: Long,
    val reportedPaymentPaise: Long,
) {
    val visits: Long get() = leadVisits + agentVisits + overdueVisits
}

data class DsrPerson(
    val employeeId: String,
    val name: String,
    val employeeCode: String,
    val active: Boolean,
    val totals: DsrTotals,
)

data class DsrReport(val person: DsrPerson, val days: List<Pair<String, DsrTotals>>)

fun FieldDsrListResponseItemsItemTotals.toTotals() = DsrTotals(
    daysPresent, firstInAt, lastOutAt, leadsCreated, leadsMovedToOnboarding, kycSubmitted, approved, rejected,
    leadVisits, agentVisits, overdueCalls, overdueVisits, customerReportedPaymentCount, customerReportedPaymentPaise,
)

fun FieldDsrDetailResponseTotals.toTotals() = DsrTotals(
    daysPresent, firstInAt, lastOutAt, leadsCreated, leadsMovedToOnboarding, kycSubmitted, approved, rejected,
    leadVisits, agentVisits, overdueCalls, overdueVisits, customerReportedPaymentCount, customerReportedPaymentPaise,
)

fun FieldDsrDetailResponseDaysItemTotals.toTotals() = DsrTotals(
    daysPresent, firstInAt, lastOutAt, leadsCreated, leadsMovedToOnboarding, kycSubmitted, approved, rejected,
    leadVisits, agentVisits, overdueCalls, overdueVisits, customerReportedPaymentCount, customerReportedPaymentPaise,
)

fun FieldDsrDetailResponse.toReport() = DsrReport(
    person = DsrPerson(employeeId, name, employeeCode, status == FieldDsrDetailResponseStatus.ACTIVE, totals.toTotals()),
    days = days.map { it.date to it.totals.toTotals() },
)

interface SalesDsrApi {
    suspend fun team(headers: Map<String, String>, range: DsrRange, cursor: String?, limit: Int = 20): Pair<List<DsrPerson>, String?>

    suspend fun report(headers: Map<String, String>, employeeId: String, range: DsrRange): DsrReport

    suspend fun activities(headers: Map<String, String>, employeeId: String, date: String, cursor: String?, limit: Int = 20): FieldDsrActivitiesResponse
}

class DefaultSalesDsrApi(private val transportProvider: () -> SessionTransport) : SalesDsrApi {
    override suspend fun team(headers: Map<String, String>, range: DsrRange, cursor: String?, limit: Int): Pair<List<DsrPerson>, String?> {
        val query = range.params() + listOf("cursor" to cursor, "limit" to limit.toString())
        val answer = executeFieldJson<FieldDsrListResponse>(transportProvider(), withQuery(FieldRoutes.fieldDsrList(), query), headers = headers)
        return answer.items.map {
            DsrPerson(it.employeeId, it.name, it.employeeCode, it.status == FieldDsrListResponseItemsItemStatus.ACTIVE, it.totals.toTotals())
        } to answer.nextCursor
    }

    override suspend fun report(headers: Map<String, String>, employeeId: String, range: DsrRange): DsrReport =
        executeFieldJson<FieldDsrDetailResponse>(
            transportProvider(), withQuery(FieldRoutes.fieldDsrDetail(employeeId), range.params()), headers = headers,
        ).toReport()

    override suspend fun activities(
        headers: Map<String, String>,
        employeeId: String,
        date: String,
        cursor: String?,
        limit: Int,
    ): FieldDsrActivitiesResponse = executeFieldJson(
        transportProvider(),
        withQuery(FieldRoutes.fieldDsrActivities(employeeId), listOf("date" to date, "cursor" to cursor, "limit" to limit.toString())),
        headers = headers,
    )

    private fun DsrRange.params() = listOf("fromDate" to from.toString(), "toDate" to to.toString())
}
