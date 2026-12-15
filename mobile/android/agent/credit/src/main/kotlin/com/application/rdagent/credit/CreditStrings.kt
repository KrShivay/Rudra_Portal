package com.application.rdagent.credit

object CreditStrings {
    const val screenTitle = "Load wallet"
    const val whereToDeposit = "Where to deposit"
    const val tabNewRequest = "New request"
    const val tabToday = "Today"

    const val editingBannerTitle = "Editing pending request"
    const val editingBannerDesc = "Account, payment mode and amount are locked. Update the other details and confirm with your TPIN."
    const val cancelEditButton = "Discard edit"
    const val updateRequestButton = "Review & update"
    const val confirmEditTitle = "Confirm request update"
    const val submitUpdateButton = "Update request"

    const val branchNameLabel = "Branch name *"
    const val branchNamePlaceholder = "Letters and spaces only (max 55)"
    const val branchCodeLabel = "Branch code *"
    const val branchCodePlaceholder = "Letters and digits (max 15)"
    const val remarksLabel = "Remarks *"
    const val remarksPlaceholder = "Note about this deposit (max 140 chars)"
    const val utrLabel = "UTR / reference *"
    const val utrPlaceholder = "6–22 letters or digits"
    const val slipSectionTitle = "Deposit slip *"
    const val slipExistingKept = "Existing deposit slip attached (choose another file to replace)"

    const val accountRequiredError = "Choose a company account."
    const val modeRequiredError = "Choose a payment mode."
    const val amountInvalidError = "Enter an amount in rupees with up to two decimal places."
    const val dateRequiredError = "Enter the deposit date."
    fun dateWindowError(days: Long): String =
        "Choose a deposit date from the last $days days through today (IST)."

    const val utrError = "Enter 6–22 letters or digits for the UTR or reference."
    const val branchNameError = "Enter the branch name (1–55 letters and spaces only)."
    const val branchCodeError = "Enter the branch code (1–15 letters and digits only)."
    const val remarksError = "Enter remarks (1–140 characters: letters, numbers, spaces, commas or dots)."
    const val slipRequiredError = "Attach a deposit slip (PNG, JPEG or PDF, up to 1 MB)."

    const val cancelDialogTitle = "Cancel this request?"
    const val cancelDialogMessage = "Your deposit request will be withdrawn if it is still pending."
    const val cancelRemarksLabel = "Cancellation remarks *"
    const val cancelRemarksPlaceholder = "Reason for cancellation (letters, numbers, spaces, commas)"
    const val cancelRemarksError = "Enter cancellation remarks (1–140 characters: letters, numbers, spaces or commas)."
}
