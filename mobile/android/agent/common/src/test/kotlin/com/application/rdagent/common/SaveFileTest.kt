package com.application.rdagent.common

import android.app.Activity
import android.content.Intent
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import com.application.rdagent.common.ui.SaveFile
import com.application.rdagent.common.ui.SaveFileContract
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class SaveFileTest {
    @Test
    fun asksTheSystemToCreateTheNamedFileAndReturnsOnlyAChosenPlace() {
        val contract = SaveFileContract()
        val intent = contract.createIntent(
            ApplicationProvider.getApplicationContext(),
            SaveFile("recharge-report.csv", "text/csv", ByteArray(0)),
        )
        assertEquals(Intent.ACTION_CREATE_DOCUMENT, intent.action)
        assertEquals("text/csv", intent.type)
        assertEquals("recharge-report.csv", intent.getStringExtra(Intent.EXTRA_TITLE))

        val chosen = Uri.parse("content://docs/1")
        assertEquals(chosen, contract.parseResult(Activity.RESULT_OK, Intent().setData(chosen)))
        assertNull(contract.parseResult(Activity.RESULT_CANCELED, Intent().setData(chosen)))
    }
}
