package com.application.rdagent

import com.application.rdagent.common.AgentModule
import com.application.rdagent.dashboard.DashboardModule
import com.application.rdagent.recharge.RechargeModule
import com.application.rdagent.bbps.BbpsModule
import com.application.rdagent.credit.CreditModule
import com.application.rdagent.settlement.SettlementModule
import com.application.rdagent.dmt.DmtModule
import com.application.rdagent.aeps.AepsModule
import com.application.rdagent.upi.UpiModule
import com.application.rdagent.pg.PgModule
import com.application.rdagent.cms.CmsModule
import com.application.rdagent.network.NetworkModule
import com.application.rdagent.registration.RegistrationModule

val allAgentModules: List<AgentModule> = listOf(DashboardModule, RechargeModule, BbpsModule, CreditModule, SettlementModule, DmtModule, AepsModule, UpiModule, PgModule, CmsModule, NetworkModule, RegistrationModule)
